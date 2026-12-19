import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Button, PageState } from '../components/ui'
import { api } from '../services/api'
import { paths } from '../routes/appRoutes'
import { firstToRecord, nextSign, unfinishedFirst, unrecordedFirst } from '../utils/signOrder'
import { useAuth } from './AuthContext'
import { LibraryContext } from './LibraryContext'
import { useUploadQueue } from './UploadQueueContext'

const EMPTY = { ready: false, ownerId: null, categories: [], videos: [], submissions: [] }
const SUBMISSION_COOLDOWN_MS = Number(import.meta.env.VITE_SUBMISSION_COOLDOWN_MS || 30_000)

// B7: everyone's library holds only their own submissions; admins read the totals from
// /admin/stats and browse submissions page by page in Admin → Submissions.
function loadLibrary(user) {
  return Promise.all([
    api.categories.list(),
    api.videos.list(),
    user ? api.submissions.list({ mine: true }) : Promise.resolve([]),
  ])
}

function isLibraryRoute(pathname) {
  return pathname === paths.library
    || pathname.startsWith('/library/')
    || pathname === paths.watch
    || pathname === paths.watchEdit
    || pathname === paths.profile
    || pathname === paths.admin
    || pathname.startsWith(`${paths.admin}/`)
}

export default function LibraryProvider({ children }) {
  const { user } = useAuth()
  const { lastSubmission } = useUploadQueue()
  const location = useLocation()
  const [data, setData] = useState(EMPTY)
  const [loadError, setLoadError] = useState(null)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const inFlight = useRef(new Map())
  const shouldLoad = Boolean(user) && isLibraryRoute(location.pathname)
  const userId = user?.id

  const refresh = useCallback(async () => {
    if (!user) throw new Error('You must be logged in to load the library.')
    const [categories, videos, submissions] = await loadLibrary(user)
    setData({ ready: true, ownerId: user.id, categories, videos, submissions })
    setLoadError(null)
  }, [user])

  // A background upload just finished: fold it into the library so counts, badges and the
  // record-again cooldown update without a page change.
  const seenSubmission = useRef(lastSubmission)
  useEffect(() => {
    if (!lastSubmission || lastSubmission === seenSubmission.current) return
    seenSubmission.current = lastSubmission
    setData((current) => (current.ready
      ? { ...current, submissions: [lastSubmission, ...current.submissions.filter((item) => item.id !== lastSubmission.id)] }
      : current))
    void refresh().catch(() => {})
  }, [lastSubmission, refresh])

  useEffect(() => {
    if (!user || !shouldLoad || (data.ready && data.ownerId === user.id)) return undefined

    let active = true
    let request = inFlight.current.get(user.id)
    if (!request) {
      request = loadLibrary(user)
      inFlight.current.set(user.id, request)
      const clearRequest = () => {
        if (inFlight.current.get(user.id) === request) inFlight.current.delete(user.id)
      }
      request.then(clearRequest, clearRequest)
    }
    request
      .then(([categories, videos, submissions]) => {
        if (active) {
          setData({ ready: true, ownerId: user.id, categories, videos, submissions })
          setLoadError(null)
        }
      })
      .catch((error) => {
        if (active) setLoadError({
          userId: user.id,
          message: error?.message || 'Unable to load the library. Try again.',
        })
      })
    return () => { active = false }
  }, [data.ownerId, data.ready, loadAttempt, shouldLoad, user, userId])

  const value = useMemo(() => {
    const { categories, videos, submissions } = data
    const categoryIds = new Set(categories.map((item) => item.id))
    const byOrder = (a, b) => (a.order || 0) - (b.order || 0)

    // Contributors only ever see published videos that belong to an existing category.
    const publishedVideos = videos.filter((item) => item.status === 'published' && categoryIds.has(item.categoryId))
    const videosIn = (categoryId) => publishedVideos.filter((item) => item.categoryId === categoryId).sort(byOrder)
    const orderedPublished = categories.flatMap((category) => videosIn(category.id))

    const mySubmissions = submissions.filter((item) => item.userId === user?.id)
    // A video can collect more than one recording over time, so "contributed" tracks whether
    // there is at least one, not whether the video is somehow finished or locked.
    const contributedIds = new Set(mySubmissions.map((item) => item.videoId))
    const hasSubmission = (videoId) => contributedIds.has(videoId)
    const submissionsFor = (videoId) => mySubmissions.filter((item) => item.videoId === videoId).sort((a, b) => b.submittedAt - a.submittedAt)
    const submissionCount = (videoId) => submissionsFor(videoId).length
    /** Server timestamp for the active record-again cooldown, or null for an older submission. */
    const lastSubmissionAt = (videoId) => {
      const latestStart = submissionsFor(videoId).reduce((latest, item) => {
        const startedAt = item.cooldownStartedAt ?? item.submittedAt
        return startedAt > latest ? startedAt : latest
      }, 0)
      return latestStart || null
    }

    const nextVideo = (video) => {
      const list = videosIn(video.categoryId)
      return list[list.findIndex((item) => item.id === video.id) + 1] || null
    }
    // Steers a contributor toward videos nobody has recorded yet, for the widest coverage.
    const nextUp = orderedPublished.find((item) => !contributedIds.has(item.id)) || null

    // Phase 16 (B3, B5, C9.7): unrecorded signs first. `pending` adds ids that count as recorded
    // although the server has not got them yet (the upload queue, the take just submitted).
    const doneWith = (pending = []) => new Set([...contributedIds, ...pending])
    const signsInOrder = (categoryId, pending) => unrecordedFirst(videosIn(categoryId), doneWith(pending))
    const firstSignIn = (categoryId, pending) => firstToRecord(videosIn(categoryId), doneWith(pending))
    const nextSignAfter = (video, pending) => nextSign(videosIn(video.categoryId), video.id, doneWith(pending))
    const categoryFinished = (category, pending) => {
      const done = doneWith(pending)
      return videosIn(category.id).every((item) => done.has(item.id))
    }
    const categoriesInOrder = (pending) => unfinishedFirst(categories.filter((item) => videosIn(item.id).length), (category) => categoryFinished(category, pending))

    return {
      ...data, publishedVideos, orderedPublished, mySubmissions, videosIn, hasSubmission, submissionsFor, submissionCount, lastSubmissionAt, nextVideo, nextUp, refresh,
      signsInOrder, firstSignIn, nextSignAfter, categoryFinished, categoriesInOrder,
      contributedCount: orderedPublished.filter((item) => contributedIds.has(item.id)).length,
      totalSubmissionCount: mySubmissions.length,
      cooldownMs: SUBMISSION_COOLDOWN_MS,

      async addCategory(values) { const created = await api.categories.create(values); await refresh(); return created },
      async editCategory(id, patch) { await api.categories.update(id, patch); await refresh() },
      async deleteCategory(id) { await api.categories.remove(id); await refresh() },
      async addVideo(values) { const created = await api.videos.create(values); await refresh(); return created },
      async editVideo(id, patch) { await api.videos.update(id, patch); await refresh() },
      async deleteVideo(id) { await api.videos.remove(id); await refresh() },
    }
  }, [data, user, refresh])

  const dataReadyForUser = Boolean(user) && data.ready && data.ownerId === user.id
  if (shouldLoad && !dataReadyForUser && loadError?.userId === user.id) {
    return <PageState
      eyebrow="Connection problem"
      title="We couldn't load the library."
      action={<Button onClick={() => {
        setLoadError(null)
        setLoadAttempt((attempt) => attempt + 1)
      }}>Try again</Button>}
    >{loadError.message}</PageState>
  }
  if (shouldLoad && !dataReadyForUser) return <div className="boot" role="status">Loading your library…</div>
  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>
}

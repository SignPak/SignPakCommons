import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import BasePlayer from '../components/BasePlayer'
import RecorderPanel from '../components/RecorderPanel'
import { Button, ButtonLink, Eyebrow, PageState } from '../components/ui'
import { useCachedVideo } from '../hooks/useCachedVideo'
import { useAuth } from '../context/AuthContext'
import { useLibrary } from '../context/LibraryContext'
import { useRecordings } from '../context/RecordingContext'
import { useUploadQueue } from '../context/UploadQueueContext'
import { UNDO_MS } from '../context/UploadQueueProvider'
import { categoryUrl, paths, watchUrl } from '../routes/appRoutes'
import { aspectOf, orientationOf } from '../utils/media'
import { uploadStatusText } from '../utils/uploadStatus'
import { prefetchVideo } from '../utils/videoCache'
import { safeRouteId } from '../utils/validators'

export default function Player() {
  const [params] = useSearchParams()
  const videoId = safeRouteId(params.get('v'))
  const { turnCameraOff } = useRecordings()
  // Phase 16 (B4): the camera stays on from sign to sign, and goes off when this page is left.
  useEffect(() => () => turnCameraOff(), [turnCameraOff])

  return <PlayerScreen videoId={videoId} />
}

/** Live "you can record again in Ns" countdown from a fixed past timestamp. Returns 0 once it has elapsed. */
function useCooldown(lastAt, cooldownMs) {
  const [now, setNow] = useState(null)

  useEffect(() => {
    if (!lastAt) return undefined
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [lastAt, cooldownMs])

  return lastAt ? Math.max(0, cooldownMs - ((now ?? lastAt) - lastAt)) : 0
}

function PlayerScreen({ videoId }) {
  const {
    publishedVideos,
    categories,
    videosIn,
    submissionCount,
    lastSubmissionAt,
    nextVideo,
    cooldownMs,
    refresh,
    nextSignAfter,
    firstSignIn,
    categoriesInOrder,
    categoryFinished,
  } = useLibrary()

  const uploads = useUploadQueue()
  const { restored, clearRestored } = uploads
  const { recordings, removeRecording, restoreRecording, turnCameraOff } = useRecordings()
  const { isAdmin } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const baseRef = useRef(null)
  const video = publishedVideos.find((item) => item.id === videoId)
  // The video downloads once and stays in the browser for 5 minutes; the next one is fetched while this one plays.
  const cached = useCachedVideo(video)
  const upNext = video ? nextVideo(video) : null
  const cachedStatus = cached.status
  useEffect(() => {
    if (cachedStatus !== 'loading' && upNext) prefetchVideo(upNext)
  }, [cachedStatus, upNext])

  // The page layout follows the video's shape: tall phone videos get a narrow window and more room for the recorder.
  const [aspectMeasurement, setAspectMeasurement] = useState({ videoId, aspect: null })
  const measuredAspect = aspectMeasurement.videoId === videoId ? aspectMeasurement.aspect : null
  // B3: after the last sign of a category, "Category done" shows in place (until the next navigation).
  const [finished, setFinished] = useState(null)
  const categoryDone = finished !== null && finished === location.key

  // B2: a take taken back with Undo opens here for review again.
  useEffect(() => {
    if (!restored || restored.videoId !== videoId) return
    restoreRecording(videoId, restored.recording)
    clearRestored()
  }, [restored, videoId, restoreRecording, clearRestored])

  const remaining = useCooldown(video ? lastSubmissionAt(video.id) : null, cooldownMs)
  // The countdown only ever counts down, so a fresh 0 -> refresh library data to reflect the new submission in badges/counts.
  const wasCoolingDown = useRef({ videoId, active: false })

  useEffect(() => {
    if (wasCoolingDown.current.videoId !== videoId) {
      wasCoolingDown.current = { videoId, active: false }
      return
    }
    if (remaining > 0) {
      wasCoolingDown.current.active = true
    } else if (wasCoolingDown.current.active) {
      wasCoolingDown.current.active = false
      refresh() 
    }
  }, [remaining, refresh, videoId])

  if (!video) {
    return (
      <PageState 
        eyebrow="Not found" 
        title="That video isn't available." 
        action={<ButtonLink to={paths.library}>Back to library</ButtonLink>}
      >
        It may have been unpublished or removed.
      </PageState>
    )
  }

  const aspect = measuredAspect ?? aspectOf(video)
  const category = categories.find((item) => item.id === video.categoryId)
  const number = videosIn(video.categoryId).findIndex((item) => item.id === video.id) + 1
  const count = submissionCount(video.id)
  // Takes in the upload queue count as recorded when choosing what comes next (B3).
  const pending = uploads.items.map((item) => item.videoId)
  const next = nextSignAfter(video, pending) ?? nextVideo(video)
  const goNext = () => navigate(next ? watchUrl(next.id) : categoryUrl(video.categoryId), next ? { state: { advanced: true } } : undefined)
  const seconds = Math.ceil(remaining / 1000)

  // B1-B3: Submit & next hands the take to the queue (held for Undo), then opens the next sign:
  // the next unrecorded one in the category, else simply the next; at the end, "Category done".
  const submitTake = ({ selfRecorded } = {}) => {
    const take = recordings[video.id]
    if (!take) throw new Error('There is no take to submit. Record one first.')
    const result = uploads.enqueue(video, take.source === 'upload' ? { ...take, selfRecorded } : take, { holdMs: UNDO_MS })
    if (!result.ok) throw new Error(result.reason)
    removeRecording(video.id)
    const following = nextSignAfter(video, [...pending, video.id])
    if (following) {
      navigate(watchUrl(following.id), { state: { advanced: true } })
      return
    }
    turnCameraOff()
    setFinished(location.key)
  }

  if (categoryDone) {
    const done = [...pending, video.id]
    const others = categoriesInOrder(done).filter((item) => item.id !== video.categoryId)
    const nextCategory = others.find((item) => !categoryFinished(item, done)) ?? others[0] ?? null
    const firstSign = nextCategory ? firstSignIn(nextCategory.id, done) : null
    return (
      <PageState
        eyebrow="Category done ✦"
        title={`You've recorded every sign in ${category?.label ?? 'this category'}.`}
        action={(
          <div className="category-done-actions">
            {firstSign && <Button onClick={() => navigate(watchUrl(firstSign.id), { state: { ready: true } })}>Next category: {nextCategory.label} →</Button>}
            <ButtonLink variant="outline" to={paths.library}>Back to library</ButtonLink>
          </div>
        )}
      >
        Thank you. Your last take uploads in the background; you can undo it in the corner for a few seconds.
      </PageState>
    )
  }

  return (
    <main className="page">
      <div className="shell player-top">
        <Link to={categoryUrl(video.categoryId)}>← Back to videos</Link>
        <span>Video {String(number).padStart(2, '0')}</span>
      </div>

      <section className="shell player-grid" data-orientation={aspect ? orientationOf(aspect) : 'landscape'}>
        <div>
          <BasePlayer video={video} videoRef={baseRef} onAspect={(aspect) => setAspectMeasurement({ videoId, aspect })} src={cached.src} loading={cached.status === 'loading'} progress={cached.progress} />
          
          <div className="player-meta">
            <div>
              <Eyebrow>{category?.label}</Eyebrow>
              <h1 className="display display-lg player-title">{video.title}</h1>
            </div>
            {/* C9.1: skipping is the exception, so it is a small link-style button. */}
            <button type="button" className="player-skip" onClick={goNext} aria-label={next ? 'Skip to the next sign' : 'Back to videos'}>
              {next ? 'Skip →' : 'Back to videos'}
            </button>
          </div>
        </div>

        <aside className="player-side">
          {uploads.itemFor(video.id) ? (
            <div className="cooldown">
              <p className="recorder-status is-live"><span aria-hidden="true">●</span> {uploadStatusText(uploads.itemFor(video.id))}</p>
              <h2 className="display display-md">
                Your recording<br /><em>is on its way.</em>
              </h2>
              <p className="recorder-copy">
                You don't have to wait. Watch and record other videos while this one uploads; details are in the corner of the screen.
              </p>
              <Button block onClick={goNext}>
                {next ? 'Next video' : 'Back to videos'} →
              </Button>
            </div>
          ) : remaining > 0 ? (
            <div className="cooldown">
              <p className="recorder-status">
                <span aria-hidden="true">✓</span> {count > 1 ? `Recorded ${count} times` : 'Recorded'}
              </p>
              <h2 className="display display-md">
                Nice work.<br /><em>Rest a moment.</em>
              </h2>
              <p className="recorder-copy">
                To keep every take a genuine, separate recording, you can record this video again in <b>{seconds}s</b>.
              </p>

              <div 
                className="cooldown-ring" 
                role="status" 
                aria-label={`${seconds} seconds until you can record again`}
              >
                <svg viewBox="0 0 100 100" aria-hidden="true">
                  <circle cx="50" cy="50" r="44" className="cooldown-track" />
                  <circle 
                    cx="50" 
                    cy="50" 
                    r="44" 
                    className="cooldown-progress" 
                    style={{ strokeDashoffset: 2 * Math.PI * 44 * (1 - remaining / cooldownMs) }} 
                  />
                </svg>
                <span>{seconds}</span>
              </div>

              <Button block onClick={goNext}>
                {next ? 'Next video' : 'Back to videos'} →
              </Button>
            </div>
          ) : (
            <RecorderPanel
              key={video.id}
              video={video}
              baseRef={baseRef}
              aspect={aspect}
              onSubmit={submitTake}
              queueFull={!uploads.hasRoomFor(recordings[video.id]?.blob?.size ?? 0)}
              // Phase 14: the file route is for contributors; admins record in the browser.
              allowFileUpload={!isAdmin}
              // Phase 16: opened from "Start recording" (B5), or the next sign after a submit (B3).
              autoOpen={Boolean(location.state?.ready)}
              advanced={Boolean(location.state?.advanced)}
            />
          )}
        </aside>
      </section>
    </main>
  )
}

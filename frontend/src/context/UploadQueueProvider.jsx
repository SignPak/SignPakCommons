import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useInRouterContext, useNavigate } from 'react-router-dom'
import UploadToaster from '../components/UploadToaster'
import { api } from '../services/api'
import { watchUrl } from '../routes/appRoutes'
import { submissionLimitProblem } from '../utils/limits'
import { useAuth } from './AuthContext'
import { useNotifications } from './NotificationContext'
import { UploadQueueContext } from './UploadQueueContext'

/** One recording uploading and one waiting in the browser. Failed ones still hold a slot until retried or discarded. */
export const MAX_QUEUED = 2
const SUCCESS_TOAST_MS = 7000
/** Phase 16 (B2): how long "Submitted — Undo" shows before the upload starts. */
export const UNDO_MS = 5000

let nextId = 0
const newId = (prefix) => `${prefix}_${Date.now()}_${nextId++}`

/**
 * Uploads submitted recordings in the background, strictly one at a time, so a contributor can
 * keep browsing, watching and recording while earlier takes are still going up.
 *
 * Mounted above LibraryProvider on purpose: that provider swaps its children for a loading screen
 * while the library loads, which would otherwise unmount an upload in progress.
 * Recordings wait in memory only; leaving the tab with uploads pending shows the browser's warning.
 */
export default function UploadQueueProvider({ children }) {
  const { user } = useAuth()
  const { notify } = useNotifications()
  const userId = user?.id
  const [items, setItems] = useState([]) // { id, videoId, title, status: held|waiting|uploading|processing|failed, progress, startedAt, size, error, recording }
  // Phase 16 (B2): timers that end each held take's Undo window, and the take last undone.
  const holds = useRef(new Map())
  const [restored, setRestored] = useState(null)
  const [toasts, setToasts] = useState([]) // finished uploads, shown briefly
  const [lastSubmission, setLastSubmission] = useState(null)
  const running = useRef(null) // { id, controller }
  const notifyRef = useRef(notify)
  useEffect(() => { notifyRef.current = notify }, [notify])

  const patch = useCallback((id, changes) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...changes } : item)))
  }, [])

  const addToast = useCallback((toast) => {
    const id = newId('toast')
    setToasts((current) => [...current, { id, ...toast }])
    setTimeout(() => setToasts((current) => current.filter((item) => item.id !== id)), SUCCESS_TOAST_MS)
  }, [])

  const run = useCallback(async (item) => {
    const controller = new AbortController()
    running.current = { id: item.id, controller }
    const { recording } = item
    try {
      // Phase 14: a video file goes to its own route; once every byte is sent, the server
      // converts it, which can take minutes ("Processing on the server…").
      const submission = recording.source === 'upload'
        ? await api.submissions.uploadFile({
          videoId: item.videoId, file: recording.blob, trimStart: recording.edit.start ?? 0,
          trimEnd: recording.edit.end ?? undefined, mirrored: recording.edit.mirrored, selfRecorded: recording.selfRecorded, signal: controller.signal,
          onProgress: (progress) => patch(item.id, progress >= 1 ? { progress: 1, status: 'processing' } : { progress }),
        })
        : await api.submissions.upload({
          videoId: item.videoId, recording: recording.blob, trimStart: recording.edit.start, trimEnd: recording.edit.end,
          mirrored: recording.edit.mirrored, duration: recording.duration, signal: controller.signal,
          onProgress: (progress) => patch(item.id, { progress }),
        })
      setItems((current) => current.filter((entry) => entry.id !== item.id))
      setLastSubmission(submission)
      addToast({ title: recording.source === 'upload' ? 'Video submitted' : 'Recording submitted', body: item.title })
      notifyRef.current({ type: 'submission', title: 'Recording submitted', body: item.title, href: watchUrl(item.videoId) }).catch(() => {})
    } catch (error) {
      if (error?.name === 'AbortError') return
      const message = error?.message || 'The upload failed.'
      patch(item.id, { status: 'failed', error: message })
      notifyRef.current({ type: 'submission', title: 'Recording not uploaded', body: `${item.title}: ${message}`, href: watchUrl(item.videoId) }).catch(() => {})
    } finally {
      if (running.current?.id === item.id) running.current = null
    }
  }, [addToast, patch])

  // The queue's heartbeat: whenever nothing is uploading, start the oldest waiting recording.
  useEffect(() => {
    if (running.current) return
    const next = items.find((item) => item.status === 'waiting')
    if (!next) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- advancing the queue is a state machine step; `running` guards against starting twice
    patch(next.id, { status: 'uploading', progress: 0, startedAt: Date.now() })
    void run(next)
  }, [items, patch, run])

  // A different person (or nobody) on this tab: drop their queue and stop the upload.
  useEffect(() => () => {
    running.current?.controller.abort()
    running.current = null
    holds.current.forEach((timer) => clearTimeout(timer))
    holds.current.clear()
    setItems([])
    setToasts([])
    setRestored(null)
  }, [userId])

  /** B2: the Undo window of a held take ends (time up, toast closed, or another take submitted). */
  const release = useCallback((id) => {
    clearTimeout(holds.current.get(id))
    holds.current.delete(id)
    setItems((current) => current.map((item) => (item.id === id && item.status === 'held' ? { ...item, status: 'waiting' } : item)))
  }, [])

  // Pending recordings only exist in this tab's memory, so warn before it is closed or reloaded.
  const pending = items.length > 0
  useEffect(() => {
    if (!pending) return undefined
    const warn = (event) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [pending])

  /**
   * Adds a take to the queue. With `holdMs` (Phase 16, B2) it waits that long first, as
   * "Submitted — Undo"; a take submitted meanwhile ends the wait of any held one at once.
   */
  const enqueue = useCallback((video, recording, { holdMs = 0 } = {}) => {
    if (!userId) return { ok: false, reason: 'Log in to submit recordings.' }
    const limitProblem = submissionLimitProblem(recording)
    if (limitProblem) return { ok: false, reason: limitProblem }
    if (items.some((item) => item.videoId === video.id)) return { ok: false, reason: 'This video is already in the upload queue.' }
    if (items.length >= MAX_QUEUED) return { ok: false, reason: 'Two recordings are already queued. Submit this one when an upload finishes.' }
    items.filter((item) => item.status === 'held').forEach((item) => release(item.id))
    const id = newId('upload')
    const held = holdMs > 0
    setItems((current) => [...current, { id, videoId: video.id, title: video.title, status: held ? 'held' : 'waiting', progress: 0, size: recording.blob?.size ?? 0, error: '', recording }])
    if (held) holds.current.set(id, setTimeout(() => release(id), holdMs))
    return { ok: true, id }
  }, [items, release, userId])

  /** B2: Undo takes a held take back out of the queue; the player page opens it for review again. */
  const undo = useCallback((id) => {
    const item = items.find((entry) => entry.id === id && entry.status === 'held')
    if (!item) return false
    clearTimeout(holds.current.get(id))
    holds.current.delete(id)
    setItems((current) => current.filter((entry) => entry.id !== id))
    setRestored({ id, videoId: item.videoId, recording: item.recording })
    return true
  }, [items])
  const clearRestored = useCallback(() => setRestored(null), [])

  const retry = useCallback((id) => patch(id, { status: 'waiting', progress: 0, error: '' }), [patch])
  const discard = useCallback((id) => {
    if (running.current?.id === id) running.current.controller.abort()
    setItems((current) => current.filter((item) => item.id !== id))
  }, [])
  const dismissToast = useCallback((id) => setToasts((current) => current.filter((item) => item.id !== id)), [])

  const value = useMemo(() => ({
    items, lastSubmission, isFull: items.length >= MAX_QUEUED, enqueue, retry, discard, undo, release, restored, clearRestored,
    itemFor: (videoId) => items.find((item) => item.videoId === videoId) || null,
  }), [items, lastSubmission, enqueue, retry, discard, undo, release, restored, clearRestored])
  const inRouter = useInRouterContext()

  return (
    <UploadQueueContext.Provider value={value}>
      {children}
      {inRouter && <UndoNavigator restored={restored} />}
      {userId && <UploadToaster items={items} toasts={toasts} onRetry={retry} onDiscard={discard} onDismiss={dismissToast} onUndo={undo} onRelease={release} />}
    </UploadQueueContext.Provider>
  )
}

/** B2: after Undo, back to that sign's page, where the take opens for review again. */
function UndoNavigator({ restored }) {
  const navigate = useNavigate()
  useEffect(() => {
    if (restored) navigate(watchUrl(restored.videoId), { state: { undone: restored.id } })
  }, [restored, navigate])
  return null
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from './AuthContext'
import { RecordingContext } from './RecordingContext'
import {
  LANDSCAPE_QUERY, applyMinimumZoom, cameraConstraints, countCameras, createPortraitStream, keptWidthPercent, needsPortraitCrop, readFacing, saveFacing,
} from '../utils/camera'

const revoke = (recording) => { if (recording?.url) URL.revokeObjectURL(recording.url) }

/** Phase 16 (B4): a camera left on in a hidden tab is turned off after this long. */
export const HIDDEN_RELEASE_MS = 60_000
const declarationKey = (userId) => `signpak.selfRecorded.${userId}`
const readDeclaration = (userId) => {
  try { return Boolean(userId) && window.sessionStorage.getItem(declarationKey(userId)) === '1' } catch { return false }
}

/**
 * Holds unsubmitted recordings in memory, keyed by video id, so a contributor can move
 * between the player and the editor without losing their take. Nothing is persisted:
 * a recording exists only until it is submitted, deleted, or the tab is closed.
 *
 * Phase 16 (B4): the camera stays on from sign to sign. It is turned off by Close camera,
 * leaving the player page (Player), the tab being hidden for over a minute, and signing out.
 */
export default function RecordingProvider({ children }) {
  const { user } = useAuth()
  const [recordings, setRecordings] = useState({})
  const latest = useRef(recordings)
  const cameraStreamRef = useRef(null)
  const cameraRequest = useRef(null)
  const cameraEpoch = useRef(0)
  const [cameraStream, setCameraStream] = useState(null)
  // Phase 15: the phone camera in use (front or back), remembered for the session, and how many
  // cameras the device has (read once the camera is allowed, when the list is complete).
  const [cameraFacing, setFacing] = useState(readFacing)
  const [cameraCount, setCameraCount] = useState(0)
  // Portrait crops of a landscape phone camera: stopping one stops its canvas and the camera.
  const croppedStreams = useRef(new WeakMap())
  // Phase 16 (A1): the phone camera's own track and whether it is cropped, for ?camdebug=1.
  const [cameraInfo, setCameraInfo] = useState(null)
  // Phase 16 (B3): the phone's full-screen camera view stays open as the next sign opens.
  const [cameraViewOpen, setCameraViewOpen] = useState(false)
  useEffect(() => { latest.current = recordings }, [recordings])

  const saveRecording = useCallback((videoId, { blob, duration, mimeType }) => {
    revoke(latest.current[videoId])
    const rounded = Math.round(duration * 10) / 10
    setRecordings((current) => ({
      ...current,
      [videoId]: { blob, duration: rounded, mimeType, url: URL.createObjectURL(blob), edit: { start: 0, end: rounded, mirrored: false } },
    }))
  }, [])

  /**
   * Phase 14: a video file the contributor chose instead of recording. Edited in the same editor;
   * `duration` is null when the browser could not read the file (it is then uploaded whole).
   */
  const saveUpload = useCallback((videoId, { file, duration, previewable }) => {
    revoke(latest.current[videoId])
    const rounded = Number.isFinite(duration) ? Math.round(duration * 10) / 10 : null
    setRecordings((current) => ({
      ...current,
      [videoId]: {
        blob: file, duration: rounded, mimeType: file.type, url: URL.createObjectURL(file), source: 'upload', previewable,
        edit: { start: 0, end: rounded, mirrored: false },
      },
    }))
  }, [])

  /** Phase 16 (B2): a take taken back with Undo, with its trim, mirror and declaration. */
  const restoreRecording = useCallback((videoId, recording) => {
    revoke(latest.current[videoId])
    setRecordings((current) => ({ ...current, [videoId]: { ...recording, url: URL.createObjectURL(recording.blob) } }))
  }, [])

  const removeRecording = useCallback((videoId) => {
    revoke(latest.current[videoId])
    setRecordings((current) => {
      const next = { ...current }
      delete next[videoId]
      return next
    })
  }, [])

  const updateEdit = useCallback((videoId, patch) => {
    setRecordings((current) => (current[videoId]
      ? { ...current, [videoId]: { ...current[videoId], edit: { ...current[videoId].edit, ...patch } } }
      : current))
  }, [])

  const setCameraFacing = useCallback((facingMode) => {
    saveFacing(facingMode)
    setFacing(facingMode)
  }, [])

  const stopStream = useCallback((stream) => {
    const stopCropped = croppedStreams.current.get(stream)
    if (stopCropped) stopCropped()
    else stream.getTracks().forEach((track) => track.stop())
  }, [])

  /**
   * The camera stream. Desktops (no options) ask exactly as before. On a phone (`phone: true`) the
   * camera is asked for its own picture in the chosen facing (Phase 16, A2); if it answers in
   * landscape while the phone is upright, what is previewed and recorded is its 3:4 centre crop.
   */
  const requestCamera = useCallback(({ phone = false, facingMode } = {}) => {
    const existing = cameraStreamRef.current
    if (existing?.getVideoTracks().some((track) => track.readyState === 'live')) {
      return Promise.resolve(existing)
    }
    if (cameraRequest.current) return cameraRequest.current

    const epoch = cameraEpoch.current
    const constraints = phone ? cameraConstraints({ phone, facingMode: facingMode ?? readFacing() }) : cameraConstraints()
    const request = navigator.mediaDevices.getUserMedia(constraints).then(async (camera) => {
      let stream = camera
      let info = null
      if (phone) {
        countCameras(navigator.mediaDevices).then(setCameraCount)
        const track = camera.getVideoTracks()[0]
        // Phase 16 (A2): widest zoom first, then crop only a picture still landscape while upright.
        await applyMinimumZoom(track)
        const settings = track?.getSettings?.() ?? {}
        const sideways = Boolean(window.matchMedia?.(LANDSCAPE_QUERY)?.matches)
        let cropped = null
        if (needsPortraitCrop(settings, sideways)) {
          cropped = await createPortraitStream(camera).catch(() => null)
          if (cropped) {
            stream = cropped.stream
            croppedStreams.current.set(stream, cropped.stop)
          }
        }
        info = { track, cropped: Boolean(cropped), keptWidth: cropped ? keptWidthPercent(settings.width, settings.height) : 100 }
      }
      if (epoch !== cameraEpoch.current) {
        stopStream(stream)
        camera.getTracks().forEach((track) => track.stop())
        throw new Error('Camera request was cancelled.')
      }
      cameraStreamRef.current = stream
      setCameraStream(stream)
      setCameraInfo(info)
      camera.getVideoTracks().forEach((track) => {
        track.addEventListener('ended', () => {
          if (cameraStreamRef.current !== stream) return
          stopStream(stream)
          cameraStreamRef.current = null
          setCameraStream(null)
          setCameraInfo(null)
        }, { once: true })
      })
      return stream
    }).finally(() => {
      if (cameraRequest.current === request) cameraRequest.current = null
    })
    cameraRequest.current = request
    return request
  }, [stopStream])

  const releaseCamera = useCallback((stream = cameraStreamRef.current) => {
    if (!stream) return
    stopStream(stream)
    if (cameraStreamRef.current === stream) {
      cameraStreamRef.current = null
      setCameraStream(null)
      setCameraInfo(null)
    }
  }, [stopStream])

  /** B4: the camera off and the full-screen view closed (leaving the page, a long-hidden tab). */
  const turnCameraOff = useCallback(() => {
    releaseCamera()
    setCameraViewOpen(false)
  }, [releaseCamera])

  // B4: hidden for over a minute (another app, the screen off), the camera is turned off.
  useEffect(() => {
    let timer = null
    const onVisibility = () => {
      clearTimeout(timer)
      if (document.visibilityState === 'hidden') timer = setTimeout(turnCameraOff, HIDDEN_RELEASE_MS)
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [turnCameraOff])

  // Different person logged in on this tab: drop whatever the previous one recorded.
  const userId = user?.id
  useEffect(() => () => {
    cameraEpoch.current += 1
    cameraRequest.current = null
    if (cameraStreamRef.current) stopStream(cameraStreamRef.current)
    cameraStreamRef.current = null
    setCameraStream(null)
    setCameraViewOpen(false)
    Object.values(latest.current).forEach(revoke)
    setRecordings({})
  }, [userId, stopStream])

  // Phase 16 (B6): "I recorded it myself" stays ticked for this tab's session once ticked (it is
  // still sent with every file). Kept per account, so another person on the tab starts unticked.
  const [declared, setDeclared] = useState(() => ({ userId, value: readDeclaration(userId) }))
  const selfRecorded = declared.userId === userId ? declared.value : readDeclaration(userId)
  const setSelfRecorded = useCallback((value) => {
    try {
      if (value) window.sessionStorage.setItem(declarationKey(userId), '1')
      else window.sessionStorage.removeItem(declarationKey(userId))
    } catch {
      // Storage refused (private mode): the tick lasts until the page is reloaded.
    }
    setDeclared({ userId, value: Boolean(value) })
  }, [userId])

  const value = useMemo(() => ({
    recordings, saveRecording, saveUpload, restoreRecording, removeRecording, updateEdit, cameraStream, requestCamera, releaseCamera, turnCameraOff, cameraFacing, setCameraFacing, cameraCount, cameraInfo,
    cameraViewOpen, setCameraViewOpen, selfRecorded, setSelfRecorded,
  }), [recordings, saveRecording, saveUpload, restoreRecording, removeRecording, updateEdit, cameraStream, requestCamera, releaseCamera, turnCameraOff, cameraFacing, setCameraFacing, cameraCount, cameraInfo,
    cameraViewOpen, selfRecorded, setSelfRecorded])
  return <RecordingContext.Provider value={value}>{children}</RecordingContext.Provider>
}

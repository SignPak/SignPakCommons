import { useCallback, useEffect, useRef, useState } from 'react'
import { useRecordings } from '../context/RecordingContext'
import { otherFacing } from '../utils/camera'
import { MAX_RECORDING_BYTES, MAX_RECORDING_MB, MAX_RECORDING_SECONDS } from '../utils/limits'

const MIME_CANDIDATES = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4']
const pickMimeType = () => MIME_CANDIDATES.find((type) => window.MediaRecorder?.isTypeSupported?.(type)) || ''

function describeError(error) {
  if (error?.name === 'NotAllowedError') return 'Camera access was blocked. Allow the camera in your browser settings, then try again.'
  if (error?.name === 'NotFoundError') return 'No camera was found. Connect one and try again.'
  if (error?.name === 'NotReadableError') return 'Your camera is being used by another app. Close it and try again.'
  return 'We could not start the camera. Check your browser permissions and try again.'
}

/**
 * Camera + MediaRecorder for one video. The finished take is stored in RecordingContext.
 * Phase 16 (B4): stopping a take, or leaving this sign for the next, leaves the camera on, so the
 * next sign starts at once; RecordingProvider and the player page decide when it is turned off.
 */
export function useRecorder(videoId) {
  const {
    recordings, saveRecording, saveUpload, removeRecording, cameraStream, requestCamera, releaseCamera, cameraFacing, setCameraFacing, cameraCount, cameraInfo,
    cameraViewOpen, setCameraViewOpen, updateEdit, selfRecorded, setSelfRecorded,
  } = useRecordings()
  const [status, setStatus] = useState('idle') // idle | requesting | recording
  const [error, setError] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const [notice, setNotice] = useState('')
  const preparedStream = useRef(null)
  const recorder = useRef(null)
  const chunks = useRef([])
  const timer = useRef(null)
  const startedAt = useRef(0)
  const recordedBytes = useRef(0)
  const cancelled = useRef(false)

  // Phase 15: `{ phone: true }` asks for the portrait phone camera (RecordingProvider.requestCamera).
  const prepare = useCallback(async (options) => {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError('Recording is not supported in this browser. Try a recent version of Chrome, Edge, Firefox or Safari.')
      return false
    }
    cancelled.current = false
    setError('')
    setStatus('requesting')
    try {
      const media = await requestCamera(options)
      if (cancelled.current) {
        releaseCamera(media)
        return false
      }
      preparedStream.current = media
      setStatus('idle')
      return true
    } catch (caught) {
      if (cancelled.current) return false
      setError(describeError(caught))
      setStatus('idle')
      return false
    }
  }, [releaseCamera, requestCamera])

  const start = useCallback(async () => {
    const media = preparedStream.current || cameraStream
    if (!media?.getVideoTracks().some((track) => track.readyState === 'live')) {
      setError('Camera access is no longer available. Allow camera access and try again.')
      return false
    }
    setError('')
    try {
      const mimeType = pickMimeType()
      const instance = new MediaRecorder(media, mimeType ? { mimeType } : undefined)
      chunks.current = []
      recordedBytes.current = 0
      cancelled.current = false
      setNotice('')
      instance.ondataavailable = (event) => {
        if (!event.data.size) return
        chunks.current.push(event.data)
        recordedBytes.current += event.data.size
      }
      instance.onstop = () => {
        clearInterval(timer.current)
        if (!cancelled.current && chunks.current.length) {
          const type = instance.mimeType || mimeType || 'video/webm'
          saveRecording(videoId, {
            blob: new Blob(chunks.current, { type }),
            duration: Math.min(Math.max((Date.now() - startedAt.current) / 1000, 0.5), MAX_RECORDING_SECONDS),
            mimeType: type,
          })
        }
        recorder.current = null
        setStatus('idle')
      }
      recorder.current = instance
      startedAt.current = Date.now()
      setElapsed(0)
      timer.current = setInterval(() => {
        const seconds = (Date.now() - startedAt.current) / 1000
        setElapsed(Math.min(seconds, MAX_RECORDING_SECONDS))
        const tooLong = seconds >= MAX_RECORDING_SECONDS
        // Leave room for the final MediaRecorder data chunk before reaching the server limit.
        const tooBig = recordedBytes.current >= MAX_RECORDING_BYTES * 0.97
        if ((tooLong || tooBig) && instance.state === 'recording') {
          setNotice(tooLong
            ? `Recording stopped at the ${MAX_RECORDING_SECONDS / 60}-minute limit.`
            : `Recording stopped at the ${MAX_RECORDING_MB} MB upload limit.`)
          instance.stop()
        }
      }, 250)
      instance.start(250)
      setStatus('recording')
      return true
    } catch (caught) {
      releaseCamera(media)
      preparedStream.current = null
      setError(describeError(caught))
      setStatus('idle')
      return false
    }
  }, [cameraStream, releaseCamera, saveRecording, videoId])

  /**
   * Phase 15: the other phone camera (front/back). The old camera is stopped first (many phones
   * can't open two at once), and the choice is remembered for the session. Not during a take.
   */
  const switchCamera = useCallback(async () => {
    if (recorder.current || status !== 'idle') return false
    const next = otherFacing(cameraFacing)
    releaseCamera(preparedStream.current || cameraStream)
    preparedStream.current = null
    setCameraFacing(next)
    setError('')
    setStatus('requesting')
    try {
      preparedStream.current = await requestCamera({ phone: true, facingMode: next })
      setStatus('idle')
      return true
    } catch (caught) {
      setError(describeError(caught))
      setStatus('idle')
      return false
    }
  }, [cameraFacing, cameraStream, releaseCamera, requestCamera, setCameraFacing, status])

  /** Phase 15: leaves the phone camera view without recording; the camera is turned off. */
  const closeCamera = useCallback(() => {
    if (recorder.current) return
    releaseCamera(preparedStream.current || cameraStream)
    preparedStream.current = null
  }, [cameraStream, releaseCamera])

  const stop = useCallback(() => {
    if (recorder.current?.state === 'recording') recorder.current.stop()
  }, [])

  const discard = useCallback(() => {
    setError('')
    setNotice('')
    removeRecording(videoId)
  }, [removeRecording, videoId])

  // Leave no active recording behind when navigating away. The camera stays on for the next sign
  // (B4); the player page turns it off when it is left.
  useEffect(() => () => {
    cancelled.current = true
    if (recorder.current?.state === 'recording') recorder.current.stop()
    clearInterval(timer.current)
    preparedStream.current = null
  }, [])

  // saveUpload: Phase 14, a chosen video file in place of a recording (RecordingProvider).
  // facingMode, cameraCount, switchCamera, closeCamera: Phase 15, recording on a phone.
  return {
    recording: recordings[videoId] || null, status, error, notice, elapsed, stream: cameraStream, prepare, start, stop, discard, saveUpload,
    facingMode: cameraFacing, cameraCount, switchCamera, closeCamera, cameraInfo, cameraViewOpen, setCameraViewOpen,
    // Phase 16: the review edits the take in place (B1) and keeps the file declaration (B6).
    updateEdit, selfRecorded, setSelfRecorded,
  }
}

import { useEffect, useRef, useState } from 'react'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useRecorder } from '../hooks/useRecorder'
import { useWakeLock } from '../hooks/useWakeLock'
import { LANDSCAPE_QUERY, PHONE_QUERY } from '../utils/camera'
import { formatTime } from '../utils/format'
import { ACCEPTED_VIDEO_FILES, MAX_FILE_UPLOAD_MB, MAX_RECORDING_SECONDS, videoFileProblem, videoLengthProblem } from '../utils/limits'
import { readVideoFile } from '../utils/videoFile'
import CameraDebug from './CameraDebug'
import { cameraDebugOn } from '../utils/cameraDebug'
import { Alert, Arrow, Button } from './ui'

/**
 * Camera preview, record/stop, delete and re-record for one video. With `allowFileUpload`
 * (contributors), a video file can be chosen instead (Phase 14): it is checked here (type, size,
 * length), then opens in the same editor as a recording.
 *
 * Phase 15, on a phone (PHONE_QUERY): Start recording opens a full-screen camera view first, with
 * the example video in a corner (player.css), Record / Switch camera / Close at the bottom, and the
 * screen kept awake while recording. A sideways phone can't start or count down. Desktops keep the
 * flow above unchanged.
 */
export default function RecorderPanel({ video, baseRef, aspect, onSaveAndEdit, allowFileUpload = false }) {
  const {
    recording, status, error, notice, elapsed, stream, prepare, start, stop, discard, saveUpload, facingMode, cameraCount, switchCamera, closeCamera, cameraInfo,
  } = useRecorder(video.id)
  // Phase 16 (A1): the camera readout, only with ?camdebug=1.
  const [debug] = useState(() => cameraDebugOn())
  const phone = useMediaQuery(PHONE_QUERY)
  const sideways = useMediaQuery(LANDSCAPE_QUERY) && phone
  const sidewaysNow = useRef(sideways)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [exampleHidden, setExampleHidden] = useState(false)
  const live = useRef(null)
  const fileInput = useRef(null)
  const countdownTimer = useRef(null)
  const starting = useRef(false)
  const [countdown, setCountdown] = useState(null)
  const [fileError, setFileError] = useState('')
  const [readingFile, setReadingFile] = useState(false)

  useEffect(() => { 
    if (live.current) live.current.srcObject = stream 
  }, [stream])

  useEffect(() => () => clearTimeout(countdownTimer.current), [])
  useEffect(() => { sidewaysNow.current = sideways }, [sideways])

  const isRecording = status === 'recording'
  const busy = status === 'requesting' || countdown !== null
  // Phone: the full-screen camera, from Start recording until the take is saved or it is closed.
  const cameraView = phone && (isRecording || countdown !== null || (cameraOpen && Boolean(stream)))
  const showCameraPreview = isRecording || countdown !== null || (!recording && stream) || cameraView
  useWakeLock(phone && isRecording)

  // No page scrolling behind the full-screen camera.
  useEffect(() => {
    if (!cameraView) return undefined
    document.documentElement.classList.add('camera-view-open')
    return () => document.documentElement.classList.remove('camera-view-open')
  }, [cameraView])

  // Recording starts the base video too, so contributors can sign along while watching.
  const startCapture = async () => {
    const started = await start()
    const base = baseRef.current
    if (started && base && (base.paused || base.ended)) base.play().catch(() => {})
  }
  // A sideways phone holds the count where it is; once upright, a full second passes before it goes on.
  const countDown = () => {
    let remaining = 3
    let held = false
    setCountdown(remaining)
    const tick = () => {
      if (sidewaysNow.current) {
        held = true
        countdownTimer.current = setTimeout(tick, 250)
        return
      }
      if (held) {
        held = false
        countdownTimer.current = setTimeout(tick, 1000)
        return
      }
      remaining -= 1
      if (remaining === 0) {
        setCountdown(null)
        starting.current = false
        startCapture()
        return
      }
      setCountdown(remaining)
      countdownTimer.current = setTimeout(tick, 1000)
    }
    countdownTimer.current = setTimeout(tick, 1000)
  }
  const begin = async () => {
    if (busy || starting.current) return
    starting.current = true
    const ready = await prepare()
    if (!ready) {
      starting.current = false
      return
    }
    countDown()
  }

  // Phone: Start recording only opens the camera; Record (in the camera view) counts down.
  const openCamera = async () => {
    if (busy || starting.current || sideways) return
    starting.current = true
    const ready = await prepare({ phone: true })
    starting.current = false
    if (ready) setCameraOpen(true)
  }
  const recordOnPhone = () => {
    if (busy || starting.current || sidewaysNow.current) return
    starting.current = true
    countDown()
  }
  const stopOnPhone = () => {
    setCameraOpen(false)
    stop()
  }
  const leaveCamera = () => {
    clearTimeout(countdownTimer.current)
    starting.current = false
    setCountdown(null)
    setCameraOpen(false)
    closeCamera()
  }

  const chooseFile = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const problem = videoFileProblem(file)
    if (problem) {
      setFileError(problem)
      return
    }
    setFileError('')
    setReadingFile(true)
    const { duration, previewable } = await readVideoFile(file)
    setReadingFile(false)
    const tooLong = videoLengthProblem(duration)
    if (tooLong) {
      setFileError(tooLong)
      return
    }
    saveUpload(video.id, { file, duration, previewable })
    onSaveAndEdit()
  }

  const switchBlocked = isRecording || countdown !== null
  const upright = sideways && <p id="recorder-upright" className="recorder-upright" role="status">Turn your phone upright to record</p>

  return (
    <div className={['recorder', cameraView && 'is-camera-view', exampleHidden && 'is-example-hidden'].filter(Boolean).join(' ')}>
      <p className={`recorder-status ${isRecording ? 'is-live' : ''}`}>
        <span aria-hidden="true">●</span> 
        {isRecording ? `Recording ${formatTime(elapsed)}` : countdown !== null ? `Starting in ${countdown}…` : recording ? 'Recording ready' : 'Your turn'}
        {isRecording && <span className="recorder-limit"> / {formatTime(MAX_RECORDING_SECONDS)} max</span>}
      </p>
      
      <h2 className="display display-md">Record<br /><em>yourself.</em></h2>
      <p className="recorder-copy">Watch the example, then make it yours. You can review, trim and delete your recording before you submit it.</p>

      <div className="recorder-stage" style={aspect ? { '--video-ar': aspect } : undefined}>
        <video
          ref={live}
          className={['recorder-video', !showCameraPreview && 'is-hidden', phone && facingMode === 'environment' && 'is-rear'].filter(Boolean).join(' ')}
          autoPlay
          muted
          playsInline
          aria-label="Live camera preview"
        />
        {!isRecording && recording && countdown === null && !cameraView && <video key={recording.url} src={recording.url} className="recorder-video" controls playsInline aria-label="Your recording" />}
        {!isRecording && !recording && !stream && <p className="recorder-empty">{busy ? 'Waiting for camera permission…' : 'Your camera preview will appear here.'}</p>}
        {debug && stream && showCameraPreview && <CameraDebug info={cameraInfo} stream={stream} />}
        {countdown !== null && (
          <div className="recorder-countdown" role="status" aria-live="assertive">
            <strong>{countdown}</strong>
            <span>Get ready</span>
          </div>
        )}
      </div>

      {cameraView ? (
        <div className="phone-camera-bar">
          {upright}
          {error && <Alert tone="error">{error}</Alert>}
          <div className="phone-camera-actions">
            <button type="button" className="phone-camera-tool" aria-pressed={exampleHidden} onClick={() => setExampleHidden((hidden) => !hidden)}>
              {exampleHidden ? 'Show example' : 'Hide example'}
            </button>
            {isRecording ? (
              <button type="button" className="phone-record is-stop" onClick={stopOnPhone} aria-label="Stop recording"><span aria-hidden="true" /></button>
            ) : (
              <button
                type="button"
                className="phone-record"
                onClick={recordOnPhone}
                disabled={busy || sideways}
                aria-label="Record"
                aria-describedby={sideways ? 'recorder-upright' : undefined}
                // The view opens with the button that records under the thumb.
                autoFocus
              >
                <span aria-hidden="true" />
              </button>
            )}
            {cameraCount > 1 && (
              <button
                type="button"
                className="phone-camera-tool"
                onClick={switchCamera}
                disabled={switchBlocked || status === 'requesting'}
                aria-describedby={switchBlocked ? 'recorder-switch-reason' : undefined}
              >
                Switch camera
              </button>
            )}
            {!isRecording && <button type="button" className="phone-camera-tool" onClick={leaveCamera}>Close camera</button>}
          </div>
          {cameraCount > 1 && switchBlocked && (
            <p id="recorder-switch-reason" className="phone-camera-reason">You can switch cameras before you record or between takes.</p>
          )}
        </div>
      ) : phone ? (
        <>
          {upright}
          <Button variant="outline" block onClick={openCamera} disabled={busy || sideways} aria-describedby={sideways ? 'recorder-upright' : undefined}>
            <span><span className="rec-dot" aria-hidden="true">●</span> {recording ? 'Record again' : 'Start recording'}</span>
          </Button>
        </>
      ) : isRecording ? (
        <Button variant="outline" block onClick={stop}>
          <span><span className="rec-dot" aria-hidden="true">■</span> Stop recording</span>
        </Button>
      ) : (
        <Button variant="outline" block onClick={begin} disabled={busy}>
          <span><span className="rec-dot" aria-hidden="true">●</span> {countdown !== null ? `Starting in ${countdown}…` : recording ? 'Record again' : 'Start recording'}</span>
        </Button>
      )}

      {!cameraView && error && <Alert tone="error">{error}</Alert>}
      {notice && !isRecording && <Alert tone="info">{notice}</Alert>}
      {recording && !isRecording && !cameraView && <button type="button" className="recorder-delete" onClick={discard}>Delete recording</button>}
      
      {!cameraView && (
        <Button block className="recorder-save" disabled={!recording || isRecording} onClick={onSaveAndEdit}>
          Save and edit video <Arrow />
        </Button>
      )}

      {allowFileUpload && !cameraView && (
        <div className="recorder-upload">
          <p className="recorder-or"><span>or</span></p>
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPTED_VIDEO_FILES}
            className="sr-only"
            tabIndex={-1}
            aria-label="Video file to upload"
            onChange={chooseFile}
          />
          <Button
            variant="outline"
            block
            onClick={() => fileInput.current?.click()}
            disabled={isRecording || busy || readingFile}
            aria-describedby="recorder-upload-hint"
          >
            {readingFile ? 'Reading the video…' : 'Upload a video file'}
          </Button>
          <p id="recorder-upload-hint" className="recorder-upload-hint">
            Already filmed yourself signing? Choose an MP4, MOV or WebM video, up to {MAX_FILE_UPLOAD_MB} MB and {MAX_RECORDING_SECONDS / 60} minutes. Sound is removed.
          </p>
          {fileError && <Alert tone="error">{fileError}</Alert>}
        </div>
      )}
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useRecorder } from '../hooks/useRecorder'
import { useWakeLock } from '../hooks/useWakeLock'
import { LANDSCAPE_QUERY, PHONE_QUERY } from '../utils/camera'
import { cameraDebugOn } from '../utils/cameraDebug'
import { formatTime } from '../utils/format'
import { ACCEPTED_VIDEO_FILES, MAX_FILE_UPLOAD_MB, MAX_RECORDING_SECONDS, videoFileProblem, videoLengthProblem } from '../utils/limits'
import { readVideoFile } from '../utils/videoFile'
import CameraDebug from './CameraDebug'
import TakeReview from './TakeReview'
import { Alert, Button } from './ui'

/**
 * Camera preview, record/stop and the review of the take for one video. With `allowFileUpload`
 * (contributors), a video file can be chosen instead (Phase 14): it is checked here (type, size,
 * length), then reviewed the same way.
 *
 * Phase 15, on a phone (PHONE_QUERY): Start recording opens a full-screen camera view, with the
 * example video in a corner (player.css), Record / Switch camera / Close at the bottom. A sideways
 * phone can't start or count down.
 *
 * Phase 16 (B1-B6): after Stop the take loops where it was recorded, with Submit & next, Retake and
 * Trim (TakeReview): on a phone inside the full-screen view, on a desktop in the panel. Submit & next
 * is `onSubmit`; the player page then opens the next sign, where the camera is still on and, on a
 * phone, the full-screen view still open. The screen stays awake while that view is open.
 */
export default function RecorderPanel({ video, baseRef, aspect, onSubmit, queueFull = false, allowFileUpload = false, autoOpen = false, advanced = false }) {
  const {
    recording, status, error, notice, elapsed, stream, prepare, start, stop, discard, saveUpload, facingMode, cameraCount, switchCamera, closeCamera, cameraInfo,
    cameraViewOpen, setCameraViewOpen, updateEdit, selfRecorded: sessionDeclared, setSelfRecorded: setSessionDeclared,
  } = useRecorder(video.id)
  // Phase 16 (A1): the camera readout, only with ?camdebug=1.
  const [debug] = useState(() => cameraDebugOn())
  const phone = useMediaQuery(PHONE_QUERY)
  const sideways = useMediaQuery(LANDSCAPE_QUERY) && phone
  const sidewaysNow = useRef(sideways)
  // The full-screen view stays open from sign to sign (RecordingProvider); without it, this panel's own.
  const [localOpen, setLocalOpen] = useState(false)
  const cameraOpen = setCameraViewOpen ? cameraViewOpen : localOpen
  const setCameraOpen = setCameraViewOpen ?? setLocalOpen
  // B6: the declaration stays ticked for the session (RecordingProvider); without it, for this panel.
  const [localDeclared, setLocalDeclared] = useState(false)
  const selfRecorded = setSessionDeclared ? sessionDeclared : localDeclared
  const setSelfRecorded = setSessionDeclared ?? setLocalDeclared
  const [exampleHidden, setExampleHidden] = useState(false)
  const root = useRef(null)
  const live = useRef(null)
  const review = useRef(null)
  const scrubbing = useRef(false)
  const startButton = useRef(null)
  const fileInput = useRef(null)
  const countdownTimer = useRef(null)
  const starting = useRef(false)
  const [countdown, setCountdown] = useState(null)
  const [fileError, setFileError] = useState('')
  const [readingFile, setReadingFile] = useState(false)
  const [playbackFailed, setPlaybackFailed] = useState(false)

  useEffect(() => {
    if (live.current) live.current.srcObject = stream
  }, [stream])

  useEffect(() => () => clearTimeout(countdownTimer.current), [])
  useEffect(() => { sidewaysNow.current = sideways }, [sideways])

  const isRecording = status === 'recording'
  const busy = status === 'requesting' || countdown !== null
  const reviewing = Boolean(recording) && !isRecording && countdown === null
  const isUpload = recording?.source === 'upload'
  const previewFailed = reviewing && isUpload && (!recording.previewable || playbackFailed || !Number.isFinite(recording.duration))
  // Phone: the full-screen view, from Start recording until it is closed, and for every review.
  const cameraView = phone && (isRecording || countdown !== null || reviewing || (cameraOpen && Boolean(stream)))
  const showCameraPreview = !reviewing && (isRecording || countdown !== null || Boolean(stream))
  useWakeLock(cameraView)

  // No page scrolling behind the full-screen view.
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
    if (busy || starting.current || sidewaysNow.current) return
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
  const leaveCamera = () => {
    clearTimeout(countdownTimer.current)
    starting.current = false
    setCountdown(null)
    setCameraOpen(false)
    closeCamera()
  }

  // B5: "Start recording" on Home or a category page opens the sign ready to record.
  const opened = useRef(false)
  useEffect(() => {
    if (!autoOpen || opened.current || recording) return
    opened.current = true
    if (phone) void openCamera()
    else {
      root.current?.scrollIntoView?.({ block: 'nearest' })
      startButton.current?.focus({ preventScroll: true })
    }
  })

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
    setPlaybackFailed(false)
    saveUpload(video.id, { file, duration, previewable })
  }

  // B1: Retake drops the take and counts down for the next one straight away; for a file,
  // "Choose another" opens the file picker again.
  const retake = () => {
    discard()
    if (isUpload) {
      fileInput.current?.click()
      return
    }
    if (!phone) {
      void begin()
      return
    }
    if (stream) {
      setCameraOpen(true)
      recordOnPhone()
    } else void openCamera()
  }

  // The take loops over the part that is kept; while a trim handle moves, it shows that moment.
  const keptEnd = (element) => (Number.isFinite(recording?.edit.end) ? recording.edit.end : element.duration)
  const loopTake = (event) => {
    const element = event.currentTarget
    if (scrubbing.current || !recording) return
    const end = keptEnd(element)
    if (element.currentTime >= end - 0.05 || element.currentTime < recording.edit.start - 0.25) {
      element.currentTime = recording.edit.start
      if (element.paused) element.play().catch(() => {})
    }
  }
  const restartTake = (event) => {
    const element = event.currentTarget
    element.currentTime = recording?.edit.start ?? 0
    element.play().catch(() => {})
  }
  // MediaRecorder files often report an infinite duration until the browser has scanned them once.
  const fixDuration = (event) => {
    const element = event.currentTarget
    if (element.duration !== Infinity) return
    element.currentTime = 1e101
    element.addEventListener('timeupdate', () => { element.currentTime = recording?.edit.start ?? 0 }, { once: true })
  }
  const scrub = (time) => {
    const element = review.current
    scrubbing.current = true
    if (!element) return
    element.pause()
    element.currentTime = time
  }
  const scrubEnd = (from) => {
    scrubbing.current = false
    const element = review.current
    if (!element) return
    element.currentTime = from
    element.play().catch(() => {})
  }

  const switchBlocked = isRecording || countdown !== null
  const upright = sideways && <p id="recorder-upright" className="recorder-upright" role="status">Turn your phone upright to record</p>
  const statusText = isRecording ? `Recording ${formatTime(elapsed)}` : countdown !== null ? `Starting in ${countdown}…` : reviewing ? (isUpload ? 'Video ready' : 'Recording ready') : 'Your turn'

  const takeReview = reviewing && (
    <TakeReview
      key={recording.url}
      recording={recording}
      phone={phone}
      previewFailed={previewFailed}
      queueFull={queueFull}
      selfRecorded={selfRecorded}
      onSelfRecorded={setSelfRecorded}
      onEdit={(patch) => updateEdit?.(video.id, patch)}
      onScrub={scrub}
      onScrubEnd={scrubEnd}
      onSubmit={(details) => onSubmit?.(details)}
      onRetake={retake}
      aspect={aspect}
    />
  )

  return (
    <div ref={root} className={['recorder', cameraView && 'is-camera-view', reviewing && 'is-reviewing', exampleHidden && 'is-example-hidden'].filter(Boolean).join(' ')}>
      <p className={`recorder-status ${isRecording ? 'is-live' : ''}`}>
        <span aria-hidden="true">●</span>
        {statusText}
        {isRecording && <span className="recorder-limit"> / {formatTime(MAX_RECORDING_SECONDS)} max</span>}
      </p>
      {/* One line on a desktop; on a phone the example above says it all (C9.1). */}
      {!phone && !reviewing && <p className="recorder-copy">Watch the example, then make it yours.</p>}

      <div className={['recorder-stage', phone && !cameraView && 'is-collapsed'].filter(Boolean).join(' ')} style={aspect ? { '--video-ar': aspect } : undefined}>
        <video
          ref={live}
          className={['recorder-video', !showCameraPreview && 'is-hidden', phone && facingMode === 'environment' && 'is-rear'].filter(Boolean).join(' ')}
          autoPlay
          muted
          playsInline
          aria-label="Live camera preview"
        />
        {reviewing && !previewFailed && (
          <video
            ref={review}
            key={recording.url}
            src={recording.url}
            className={['recorder-review', recording.edit.mirrored && 'is-mirrored'].filter(Boolean).join(' ')}
            autoPlay
            muted
            playsInline
            aria-label={isUpload ? 'Your video' : 'Your recording'}
            onLoadedMetadata={fixDuration}
            onTimeUpdate={loopTake}
            onEnded={restartTake}
            onError={isUpload ? () => setPlaybackFailed(true) : undefined}
          />
        )}
        {!isRecording && !reviewing && !stream && <p className="recorder-empty">{busy ? 'Waiting for camera permission…' : 'Your camera preview will appear here.'}</p>}
        {debug && stream && showCameraPreview && <CameraDebug info={cameraInfo} stream={stream} />}
        {countdown !== null && (
          <div className="recorder-countdown" role="status" aria-live="assertive">
            <strong>{countdown}</strong>
            <span>Get ready</span>
          </div>
        )}
      </div>

      {cameraView ? (
        <div className={['phone-camera-bar', reviewing && 'is-review'].filter(Boolean).join(' ')}>
          {reviewing ? takeReview : (
            <>
              {upright}
              {error && <Alert tone="error">{error}</Alert>}
              {notice && !isRecording && <Alert tone="info">{notice}</Alert>}
              <div className="phone-camera-actions">
                <button type="button" className="phone-camera-tool" aria-pressed={exampleHidden} onClick={() => setExampleHidden((hidden) => !hidden)}>
                  {exampleHidden ? 'Show example' : 'Hide example'}
                </button>
                {isRecording ? (
                  <button type="button" className="phone-record is-stop" onClick={stop} aria-label="Stop recording"><span aria-hidden="true" /></button>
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
            </>
          )}
        </div>
      ) : reviewing ? takeReview : (
        <>
          {phone && upright}
          {phone ? (
            <Button ref={startButton} block onClick={openCamera} disabled={busy || sideways} aria-describedby={sideways ? 'recorder-upright' : undefined}>
              <span><span className="rec-dot" aria-hidden="true">●</span> Start recording</span>
            </Button>
          ) : isRecording ? (
            <Button variant="outline" block onClick={stop}>
              <span><span className="rec-dot" aria-hidden="true">■</span> Stop recording</span>
            </Button>
          ) : (
            <Button ref={startButton} block onClick={begin} disabled={busy} autoFocus={advanced}>
              <span><span className="rec-dot" aria-hidden="true">●</span> {countdown !== null ? `Starting in ${countdown}…` : 'Start recording'}</span>
            </Button>
          )}
          {error && <Alert tone="error">{error}</Alert>}
          {notice && !isRecording && <Alert tone="info">{notice}</Alert>}
        </>
      )}

      {allowFileUpload && (
        <div className={['recorder-upload', (cameraView || reviewing) && 'is-hidden'].filter(Boolean).join(' ')}>
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPTED_VIDEO_FILES}
            className="sr-only"
            tabIndex={-1}
            aria-label="Video file to upload"
            onChange={chooseFile}
          />
          {!(cameraView || reviewing) && (
            <>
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
                Filmed yourself already? Choose an MP4, MOV or WebM video, up to {MAX_FILE_UPLOAD_MB} MB and {MAX_RECORDING_SECONDS / 60} minutes. Sound is removed.
              </p>
            </>
          )}
          {fileError && <Alert tone="error">{fileError}</Alert>}
        </div>
      )}
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import ResponsiveVideo from '../components/ResponsiveVideo'
import TrimSlider from '../components/TrimSlider'
import { Alert, Arrow, Button, ButtonLink, Eyebrow, PageState } from '../components/ui'
import { useLibrary } from '../context/LibraryContext'
import { useRecordings } from '../context/RecordingContext'
import { useUploadQueue } from '../context/UploadQueueContext'
import { UNDO_MS } from '../context/UploadQueueProvider'
import { paths, watchUrl } from '../routes/appRoutes'
import { formatTime } from '../utils/format'
import { formatMegabytes, LARGE_FILE_BYTES } from '../utils/limits'
import { aspectOf, orientationOf } from '../utils/media'
import { safeRouteId } from '../utils/validators'

export default function RecordingEditor() {
  const [params] = useSearchParams()
  const videoId = safeRouteId(params.get('v'))

  return <EditScreen key={videoId} videoId={videoId} />
}

function EditScreen({ videoId }) {
  const { publishedVideos, nextSignAfter } = useLibrary()
  const uploads = useUploadQueue()
  const { recordings, removeRecording, updateEdit } = useRecordings()
  const navigate = useNavigate()
  const video = publishedVideos.find((item) => item.id === videoId)
  const recording = recordings[videoId]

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

  if (!recording) {
    return (
      <PageState 
        eyebrow="Nothing to edit" 
        title="Record a take first." 
        action={<ButtonLink to={watchUrl(video.id)}>Back to video</ButtonLink>}
      >
        You need a recording before you can trim it.
      </PageState>
    )
  }

  return (
    <Editor
      video={video} 
      recording={recording}
      onEdit={(patch) => updateEdit(video.id, patch)}
      queueFull={!uploads.hasRoomFor(recording.blob?.size ?? 0)}
      onSubmit={({ selfRecorded } = {}) => {
        // Hand the take to the background queue (held for Undo, Phase 16 B2), then open the next sign.
        const result = uploads.enqueue(video, recording.source === 'upload' ? { ...recording, selfRecorded } : recording, { holdMs: UNDO_MS })
        if (!result.ok) throw new Error(result.reason)
        removeRecording(video.id)
        const next = nextSignAfter?.(video, [...(uploads.items ?? []).map((item) => item.videoId), video.id])
        navigate(watchUrl(next?.id ?? video.id), { state: { advanced: true } })
      }}
    />
  )
}

/**
 * The editor for a camera recording or, since Phase 14, an uploaded video file. A file previews
 * muted (the server removes the sound), needs the self-recorded declaration before it can be
 * submitted, and when the browser cannot play it, goes up whole, untrimmed.
 *
 * Phase 16: takes are reviewed where they are recorded (TakeReview); this page stays as a deep
 * link. The trim applies when a handle is let go (B2), and Submit queues the take with a few
 * seconds to undo it, then opens the next sign.
 */
function Editor({ video, recording, queueFull, onEdit, onSubmit }) {
  const preview = useRef(null)
  const { start, end, mirrored } = recording.edit
  const total = recording.duration
  const isUpload = recording.source === 'upload'
  const noun = isUpload ? 'video' : 'recording'
  const [playbackFailed, setPlaybackFailed] = useState(false)
  const previewFailed = isUpload && (!recording.previewable || playbackFailed || !Number.isFinite(total))
  const [selfRecorded, setSelfRecorded] = useState(false)
  const [trimRange, setTrimRange] = useState({ start, end })
  const latestRange = useRef(trimRange)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(start)
  // Recordings made on a phone are tall, webcam ones wide: the editor window takes the recording's own shape.
  const [aspect, setAspect] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // MediaRecorder files often report an infinite duration until the browser has scanned them once.
  useEffect(() => {
    const element = preview.current
    if (!element) return undefined
    const fix = () => {
      if (element.duration !== Infinity) return
      element.currentTime = 1e101
      element.addEventListener('timeupdate', () => { element.currentTime = trimRange.start }, { once: true })
    }
    element.addEventListener('loadedmetadata', fix)
    return () => element.removeEventListener('loadedmetadata', fix)
  }, [recording.url, trimRange.start])

  const togglePlay = () => {
    const element = preview.current
    if (!element.paused) { 
      element.pause()
      return 
    }
    if (element.currentTime < trimRange.start || element.currentTime >= trimRange.end - 0.05) {
      element.currentTime = trimRange.start
    }
    element.play().catch(() => {})
  }

  const onTimeUpdate = (event) => {
    const element = event.currentTarget
    setTime(element.currentTime)
    if (!element.paused && element.currentTime >= trimRange.end) { 
      element.pause()
      element.currentTime = trimRange.end 
    }
  }

  const change = (patch) => {
    latestRange.current = { ...latestRange.current, ...patch }
    setTrimRange(latestRange.current)
    if (preview.current) {
      preview.current.currentTime = patch.start ?? patch.end ?? trimRange.start
    }
  }

  // B2: the trim applies when a handle is let go.
  const applyTrim = () => {
    onEdit(latestRange.current)
    if (preview.current) {
      preview.current.currentTime = latestRange.current.start
    }
  }

  const submit = () => {
    setBusy(true)
    setError('')
    try { 
      onSubmit({ selfRecorded })
    } catch (caught) { 
      setError(caught.message || `Your ${noun} could not be submitted. Try again.`)
      setBusy(false) 
    }
  }

  // Why Submit is unavailable, said next to it (Phase 14, as the admin forms do since Phase 13).
  const submitReason = queueFull ? ''
    : isUpload && !selfRecorded ? 'Tick the box above to confirm this video shows you signing and that you recorded it yourself.'
      : ''
  const canSubmit = !queueFull && (!isUpload || selfRecorded)
  const large = isUpload && recording.blob?.size >= LARGE_FILE_BYTES

  return (
    <main className="page">
      <nav className="shell breadcrumb" aria-label="Breadcrumb">
        <Link to={watchUrl(video.id)}>← Back to video</Link>
        <span>/</span>
        <b>Edit your {noun}</b>
      </nav>

      <section className="shell editor-grid" data-orientation={aspect ? orientationOf(aspect) : 'landscape'}>
        <div>
          <Eyebrow>{video.title}</Eyebrow>
          <h1 className="display display-xl">Make it <em>yours.</em></h1>
          <p className="lede">Review your {noun} before you submit it.</p>
          
          {previewFailed ? (
            <Alert tone="info">
              Your browser can't play this file, so it can't be previewed or trimmed here. You can still submit it whole: the server converts it and removes the sound.
            </Alert>
          ) : (
          <div className="editor-stage">
            <ResponsiveVideo
              videoRef={preview}
              src={recording.url}
              aspect={aspect ?? aspectOf(video)}
              onAspect={setAspect}
              frameClassName="editor-frame"
              className={`editor-video ${mirrored ? 'is-mirrored' : ''}`}
              playsInline
              onClick={togglePlay}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onTimeUpdate={onTimeUpdate}
              onError={isUpload ? () => setPlaybackFailed(true) : undefined}
              muted={isUpload}
              aria-label={`Preview of your ${noun}`}
            >
              <button
                type="button"
                className="editor-play"
                onClick={togglePlay}
                aria-label={playing ? 'Pause preview' : 'Play preview'}
              >
                {playing ? 'Ⅱ' : '▶'}
              </button>
              <span className="editor-time">
                {formatTime(Math.max(time - trimRange.start, 0))} / {formatTime(trimRange.end - trimRange.start)}
              </span>
            </ResponsiveVideo>
          </div>
          )}
          {/* Below the black stage, not inside it, so it is readable (QA-20, found at phone size in Phase 15). */}
          {isUpload && !previewFailed && <p className="editor-note">Sound is removed when you upload.</p>}
        </div>

        <aside className="editor-side">
          {!previewFailed && (
          <>
          <h2 className="editor-side-title display display-sm">Trim video</h2>
          <p className="editor-side-copy">Drag the handles to keep only the part you want. Your preview only plays the selected range.</p>
          
          <TrimSlider 
            total={total} 
            start={trimRange.start} 
            end={trimRange.end} 
            src={recording.url} 
            mirrored={mirrored} 
            aspect={aspect}
            onChange={change}
            onCommit={applyTrim}
          />
          
          <div className="trim-times">
            <span>Start {formatTime(trimRange.start)}</span>
            <span>Keeping {formatTime(trimRange.end - trimRange.start)}</span>
            <span>End {formatTime(trimRange.end)}</span>
          </div>
          </>
          )}

          <label className="toggle">
            <span>Mirror video</span>
            <input 
              type="checkbox" 
              checked={mirrored} 
              onChange={(event) => onEdit({ mirrored: event.target.checked })} 
            />
          </label>

          {isUpload && (
            <label className="toggle editor-declaration">
              <span>This video shows me signing, and I recorded it myself.</span>
              <input
                type="checkbox"
                checked={selfRecorded}
                onChange={(event) => setSelfRecorded(event.target.checked)}
              />
            </label>
          )}

          {large && (
            <p className="editor-note">
              This file is {formatMegabytes(recording.blob.size)}. Wi-Fi is best: on mobile data it can take a while and use that much data. You can keep browsing while it uploads.
            </p>
          )}

          {error && <Alert tone="error">{error}</Alert>}
          {queueFull && <Alert tone="info">Your upload queue is full. You can submit this one as soon as an upload finishes.</Alert>}

          {/* B2: no confirmation step; "Submitted — Undo" shows in the corner for a few seconds. */}
          <Button
            block
            className="editor-submit"
            onClick={submit}
            disabled={!canSubmit || busy}
            aria-describedby={submitReason ? 'editor-submit-reason' : undefined}
          >
            Submit {noun} <Arrow />
          </Button>
          {submitReason && <p id="editor-submit-reason" className="editor-reason">{submitReason}</p>}

          <Link to={watchUrl(video.id)} className="editor-back">Back to player</Link>
        </aside>
      </section>
    </main>
  )
}

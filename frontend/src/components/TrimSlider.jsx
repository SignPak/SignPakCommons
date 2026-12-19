import { useCallback, useEffect, useRef, useState } from 'react'
import { formatTime } from '../utils/format'
import { DEFAULT_ASPECT } from '../utils/media'

/**
 * Two-handle range slider. Values are seconds; `total` is the full recording length.
 * Phase 16 (B2): `onCommit` runs when a handle is let go (the input's own change event, which also
 * fires for each key press), so the trim applies without a Confirm button. `preview: false` leaves
 * out the small frame preview, for when the take itself shows the moment (a phone).
 */
export default function TrimSlider({ total, start, end, src, mirrored, aspect, onChange, onCommit, preview = true }) {
  const frameVideo = useRef(null)
  const startInput = useRef(null)
  const endInput = useRef(null)
  const commitRef = useRef(onCommit)
  useEffect(() => { commitRef.current = onCommit }, [onCommit])
  useEffect(() => {
    const inputs = [startInput.current, endInput.current].filter(Boolean)
    const commit = () => commitRef.current?.()
    inputs.forEach((input) => input.addEventListener('change', commit))
    return () => inputs.forEach((input) => input.removeEventListener('change', commit))
  }, [])
  const frameCanvas = useRef(null)
  const latestPreview = useRef(start)
  const [previewTime, setPreviewTime] = useState(start)
  const [showPreview, setShowPreview] = useState(false)

  const drawFrame = useCallback((video) => {
    const canvas = frameCanvas.current
    if (!canvas || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return
    const context = canvas.getContext('2d')
    if (!context) return
    const scale = Math.min(canvas.width / video.videoWidth, canvas.height / video.videoHeight)
    const width = video.videoWidth * scale
    const height = video.videoHeight * scale
    context.fillStyle = '#000'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(video, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height)
  }, [])

  useEffect(() => {
    latestPreview.current = previewTime
    const video = frameVideo.current
    if (!video || video.readyState < 1 || !Number.isFinite(video.duration)) return
    const target = Math.min(Math.max(previewTime, 0), video.duration)
    if (Math.abs(video.currentTime - target) > 0.08) video.currentTime = target
    else drawFrame(video)
  }, [previewTime, showPreview, drawFrame])

  const onFrameMetadata = (event) => {
    const video = event.currentTarget
    if (video.duration === Infinity) {
      video.currentTime = 1e101
      video.addEventListener('timeupdate', () => {
        video.currentTime = latestPreview.current
      }, { once: true })
      return
    }
    video.currentTime = Math.min(Math.max(latestPreview.current, 0), video.duration)
  }

  const onFrameSeeked = (event) => {
    const video = event.currentTarget
    const target = Math.min(Math.max(latestPreview.current, 0), video.duration)
    if (Math.abs(video.currentTime - target) > 0.08) {
      video.currentTime = target
      return
    }
    drawFrame(video)
  }

  const updatePreview = (event) => {
    const value = Number(event.currentTarget.value)
    latestPreview.current = value
    setPreviewTime(value)
    setShowPreview(true)
  }

  // Hover preview keeps the video's shape: the longest side is 144px, portrait or landscape.
  const ratio = aspect || DEFAULT_ASPECT
  const previewWidth = ratio >= 1 ? 144 : Math.round(144 * ratio)
  const previewHeight = ratio >= 1 ? Math.round(144 / ratio) : 144
  const gap = Math.min(0.5, total / 2)
  const safeTotal = Math.max(total, 0.1)
  const left = (start / safeTotal) * 100
  const right = 100 - (end / safeTotal) * 100
  const previewPosition = (previewTime / safeTotal) * 100

  return <div className={preview ? 'trim' : 'trim is-compact'} onPointerLeave={() => setShowPreview(false)}>
    <video
      ref={frameVideo}
      className="trim-frame-source"
      src={src}
      muted
      playsInline
      preload="auto"
      aria-hidden="true"
      tabIndex="-1"
      onLoadedMetadata={onFrameMetadata}
      onLoadedData={(event) => drawFrame(event.currentTarget)}
      onSeeked={onFrameSeeked}
    />
    {preview && showPreview && <div className="trim-preview" style={{ left: `clamp(4.5rem, ${previewPosition}%, calc(100% - 4.5rem))` }} aria-hidden="true">
      <canvas ref={frameCanvas} className={`trim-preview-frame ${mirrored ? 'is-mirrored' : ''}`} width={previewWidth} height={previewHeight} />
      <span>{formatTime(previewTime)}</span>
    </div>}
    <div className="trim-track"><span className="trim-fill" style={{ left: `${left}%`, right: `${right}%` }} /></div>
    <input ref={startInput} type="range" min="0" max={total} step="0.1" value={start} aria-label="Trim start" aria-valuetext={formatTime(start)} onPointerEnter={updatePreview} onPointerMove={updatePreview} onFocus={updatePreview} onBlur={() => setShowPreview(false)} onChange={(event) => { updatePreview(event); onChange({ start: Math.min(Number(event.target.value), end - gap) }) }} />
    <input ref={endInput} type="range" min="0" max={total} step="0.1" value={end} aria-label="Trim end" aria-valuetext={formatTime(end)} onPointerEnter={updatePreview} onPointerMove={updatePreview} onFocus={updatePreview} onBlur={() => setShowPreview(false)} onChange={(event) => { updatePreview(event); onChange({ end: Math.max(Number(event.target.value), start + gap) }) }} />
  </div>
}

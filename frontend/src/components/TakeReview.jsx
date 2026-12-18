import { useContext, useRef, useState } from 'react'
import { AuthContext } from '../context/AuthContext'
import { formatTime } from '../utils/format'
import { formatMegabytes, LARGE_FILE_BYTES } from '../utils/limits'
import TrimSlider from './TrimSlider'
import { Alert, Arrow, Button } from './ui'

const noteKey = (userId) => `signpak.submitNoteSeen.${userId}`
const noteSeen = (userId) => {
  try { return window.localStorage.getItem(noteKey(userId)) === '1' } catch { return false }
}

/**
 * Phase 16 (B1, B2, B6, C9): the take just recorded (or the file just chosen), reviewed where it was
 * made. The take itself loops in the recorder window (RecorderPanel); this is what goes with it:
 * Submit & next, Retake and Trim. The trim (with Mirror) opens under the take on a desktop and as a
 * bottom sheet on a phone, and applies when a handle is let go. A file needs the "I recorded it
 * myself" tick, which stays ticked for the session. The first time, a short note says how
 * submitting works; it is not shown again to that account once dismissed.
 */
export default function TakeReview({
  recording, phone = false, previewFailed = false, queueFull = false, selfRecorded = false, onSelfRecorded,
  onEdit, onScrub, onScrubEnd, onSubmit, onRetake, aspect,
}) {
  const userId = useContext(AuthContext)?.user?.id ?? 'guest'
  const [showNote, setShowNote] = useState(() => !noteSeen(userId))
  const isUpload = recording.source === 'upload'
  const total = recording.duration
  const [range, setRange] = useState({ start: recording.edit.start, end: recording.edit.end })
  const latest = useRef(range)
  const [trimOpen, setTrimOpen] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const dismissNote = () => {
    try { window.localStorage.setItem(noteKey(userId), '1') } catch { /* private mode: shown again next time */ }
    setShowNote(false)
  }

  // While a handle moves, the take shows that moment; when it is let go, the trim applies and the
  // take loops the kept part again.
  const change = (patch) => {
    latest.current = { ...latest.current, ...patch }
    setRange(latest.current)
    onScrub?.(patch.start ?? patch.end)
  }
  const commit = () => {
    onEdit(latest.current)
    onScrubEnd?.(latest.current.start)
  }

  const reason = queueFull ? ''
    : isUpload && !selfRecorded ? 'Tick the box above to confirm this video shows you signing and that you recorded it yourself.'
      : ''
  const canSubmit = !queueFull && (!isUpload || selfRecorded) && !busy
  const large = isUpload && recording.blob?.size >= LARGE_FILE_BYTES

  const submit = () => {
    setBusy(true)
    setError('')
    try {
      onSubmit({ selfRecorded })
    } catch (caught) {
      setError(caught.message || `Your ${isUpload ? 'video' : 'recording'} could not be submitted. Try again.`)
      setBusy(false)
    }
  }

  return (
    <div className={['take-review', phone && 'is-phone'].filter(Boolean).join(' ')}>
      {showNote && (
        <div className="submit-note" role="note" aria-label="How submitting works">
          <p><b>How submitting works.</b> Submit &amp; next sends this take and opens the next sign. You can undo for 5 seconds; once uploaded, a take can't be watched, edited or deleted.</p>
          <button type="button" className="submit-note-close" onClick={dismissNote}>Got it</button>
        </div>
      )}
      {previewFailed && (
        <Alert tone="info">
          Your browser can't play this file, so it can't be previewed or trimmed here. You can still submit it whole: the server converts it and removes the sound.
        </Alert>
      )}
      {isUpload && !previewFailed && <p className="take-note">Sound is removed when you upload.</p>}
      {isUpload && (
        <label className="take-declaration">
          <input type="checkbox" checked={selfRecorded} onChange={(event) => onSelfRecorded(event.target.checked)} />
          <span>This video shows me signing, and I recorded it myself.</span>
        </label>
      )}
      {large && (
        <p className="take-note">
          This file is {formatMegabytes(recording.blob.size)}. Wi-Fi is best: on mobile data it can take a while and use that much data.
        </p>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      {queueFull && <Alert tone="info">Two recordings are already queued. You can submit this one as soon as an upload finishes.</Alert>}

      <div className="take-actions">
        <Button
          className="take-submit"
          onClick={submit}
          disabled={!canSubmit}
          aria-describedby={reason ? 'take-submit-reason' : undefined}
          // The take is ready: Enter or Space submits it straight away.
          autoFocus={!phone}
        >
          Submit &amp; next <Arrow />
        </Button>
        <Button variant="outline" className="take-secondary" onClick={onRetake}>{isUpload ? 'Choose another' : 'Retake'}</Button>
        {!previewFailed && Number.isFinite(total) && (
          <Button variant="outline" className="take-secondary" aria-expanded={trimOpen} aria-controls="take-trim" onClick={() => setTrimOpen((open) => !open)}>
            Trim
          </Button>
        )}
      </div>
      {reason && <p id="take-submit-reason" className="take-reason">{reason}</p>}

      {trimOpen && (
        <div id="take-trim" className={['take-trim', phone && 'is-sheet'].filter(Boolean).join(' ')} role="group" aria-label="Trim and mirror">
          <TrimSlider
            total={total}
            start={range.start}
            end={range.end}
            src={recording.url}
            mirrored={recording.edit.mirrored}
            aspect={aspect}
            onChange={change}
            onCommit={commit}
            preview={!phone}
          />
          <div className="trim-times">
            <span>Start {formatTime(range.start)}</span>
            <span>Keeping {formatTime(range.end - range.start)}</span>
            <span>End {formatTime(range.end)}</span>
          </div>
          <div className="take-trim-foot">
            <label className="take-mirror">
              <input type="checkbox" checked={recording.edit.mirrored} onChange={(event) => onEdit({ mirrored: event.target.checked })} />
              <span>Mirror video</span>
            </label>
            {phone && <Button variant="outline" className="take-secondary" onClick={() => setTrimOpen(false)}>Done</Button>}
          </div>
        </div>
      )}
    </div>
  )
}

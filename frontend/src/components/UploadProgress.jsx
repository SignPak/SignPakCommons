/**
 * Phase 13: the one progress display of an admin upload form, "Processing… 40%" while the video
 * is prepared in the browser, then "Uploading… 25%". Controls disabled meanwhile point at `id`
 * with aria-describedby.
 */
export default function UploadProgress({ id, phase }) {
  const percent = Math.round((phase.progress || 0) * 100)
  return (
    <div className="prep-progress field-wide" role="status" aria-live="polite">
      <progress max="1" value={phase.progress || 0} aria-label={phase.step === 'processing' ? 'Processing the video' : 'Uploading the video'} />
      <span id={id}>{phase.step === 'processing' ? 'Processing…' : 'Uploading…'} {percent}%</span>
    </div>
  )
}

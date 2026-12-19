import { LARGE_FILE_BYTES } from './limits'

const percent = (fraction) => `${Math.round((fraction || 0) * 100)}%`

/** One line for an upload's state: waiting, "Uploading… n%", processing (files) or failed. */
export function uploadStatusText(item) {
  if (item.status === 'failed') return 'Upload failed'
  if (item.status === 'held') return 'Submitted'
  if (item.status === 'processing') return 'Processing on the server…'
  if (item.status === 'uploading') return `Uploading… ${percent(item.progress)}`
  return 'Waiting to upload'
}

/**
 * Phase 14: the time left for a large upload, from how fast it has gone so far (`now` and
 * `startedAt` in ms). Empty until there is enough to go on.
 */
export function timeLeftText(item, now = Date.now()) {
  if (item.status !== 'uploading' || !item.startedAt || !(item.size >= LARGE_FILE_BYTES)) return ''
  const progress = item.progress || 0
  const elapsed = (now - item.startedAt) / 1000
  if (progress < 0.02 || elapsed < 3) return 'Working out the time left…'
  const seconds = (elapsed / progress) * (1 - progress)
  if (seconds < 60) return 'Less than a minute left'
  const minutes = Math.round(seconds / 60)
  return minutes === 1 ? 'About 1 minute left' : `About ${minutes} minutes left`
}

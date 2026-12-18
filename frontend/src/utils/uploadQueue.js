/**
 * Phase 16 follow-up: one take uploading and up to five waiting, so Submit & next never waits on a
 * slow connection. Takes wait in this tab's memory, so their total size is capped too (300 MB). A
 * held (Undo) take and a failed one count until they upload or are discarded. An empty queue always
 * takes one take; that take's own size limit still applies.
 */
export const MAX_QUEUED = 6
export const MAX_QUEUED_BYTES = 300 * 1024 * 1024
export const QUEUE_FULL_MESSAGE = 'Your upload queue is full. You can submit this one as soon as an upload finishes.'
const queuedBytes = (items) => items.reduce((total, item) => total + (item.size || 0), 0)
/** Whether a take of `size` bytes can join the queue now. */
export function queueHasRoom(items, size = 0) {
  if (!items.length) return true
  return items.length < MAX_QUEUED && queuedBytes(items) + size <= MAX_QUEUED_BYTES
}

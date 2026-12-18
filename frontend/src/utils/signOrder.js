/**
 * Phase 16 (B3, C9.7): the order signs are offered in. Signs the contributor has not recorded come
 * first, then the recorded ones; within each group the category's own order is kept. `done` is a
 * Set of video ids that count as recorded (submitted, or waiting in the upload queue).
 */

/** The category's videos (already in category order), unrecorded first. */
export function unrecordedFirst(videos, done) {
  return [...videos.filter((video) => !done.has(video.id)), ...videos.filter((video) => done.has(video.id))]
}

/** The sign to open first in a category: its first unrecorded one, else its first. */
export function firstToRecord(videos, done) {
  return videos.find((video) => !done.has(video.id)) ?? videos[0] ?? null
}

/**
 * The sign after `currentId` (B3): the next unrecorded one in the category, looking after the
 * current sign first and then from the start; when every sign is recorded, simply the next one.
 * Null at the end of the category with nothing left to record: the "Category done" screen.
 */
export function nextSign(videos, currentId, done) {
  const index = videos.findIndex((video) => video.id === currentId)
  const after = videos.slice(index + 1)
  const before = index > 0 ? videos.slice(0, index) : []
  const unrecorded = [...after, ...before].find((video) => video.id !== currentId && !done.has(video.id))
  return unrecorded ?? after[0] ?? null
}

/** Categories with something left to record first (C9.7), each group in its own order. */
export function unfinishedFirst(categories, isFinished) {
  return [...categories.filter((category) => !isFinished(category)), ...categories.filter((category) => isFinished(category))]
}

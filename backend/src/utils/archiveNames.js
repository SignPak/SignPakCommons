/**
 * Phase 16 (D1): names in the archive (contributor recordings on Google Drive, or the local
 * driver's folders), readable by a person browsing Drive:
 *
 *   commons/<Contributor name> (<id6>)/<Category label>/<Sign title>/<sign_slug>__take-01__2026-12-15.mp4
 *
 * Folder names keep the original letters and case (Urdu included). Only what Drive, Windows or a
 * download would choke on is removed: / \ : * ? " < > |, control characters, and leading or
 * trailing dots and spaces. File names use an ASCII slug, so they survive any tool the ML team uses.
 */

export const ARCHIVE_ROOT = 'commons'
export const MAX_NAME = 80

// eslint-disable-next-line no-control-regex -- control characters are exactly what is removed
const UNSAFE = /[/\\:*?"<>|\u0000-\u001f\u007f-\u009f]/g

/** A readable folder name, or '' when nothing usable is left. */
export function folderName(value) {
  const cleaned = String(value ?? '')
    .normalize('NFC')
    .replace(UNSAFE, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME)
    .replace(/^[.\s]+|[.\s]+$/g, '')
  return cleaned
}

/** Lower-case ASCII words joined by "_" ('' when the text has no Latin letters or digits). */
export function asciiSlug(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, MAX_NAME)
    .replace(/_+$/g, '')
}

/** The last 6 characters of an ObjectId (or any id), as the contributor folder's short id. */
export const shortId = (id) => String(id).slice(-6)

/** "Ayesha Khan (a1b2c3)". A contributor whose name has nothing usable left is "Contributor (a1b2c3)". */
export function contributorFolderName(user) {
  const name = folderName(`${user.firstName ?? ''} ${user.surname ?? ''}`)
  return `${name || 'Contributor'} (${shortId(user._id ?? user.id)})`
}

/** Phase 16.1: what a deleted account's contributor folder is renamed to: no name, only the short id. */
export const deletedContributorFolderName = (user) => `Deleted contributor (${shortId(user._id ?? user.id)})`

/**
 * A category or sign folder: its own label, else the video's English (Latin-letter) title, else
 * the item's id. Never "untitled".
 */
export function itemFolderName(label, { videoTitle, id }) {
  return folderName(label) || asciiSlug(videoTitle) || String(id)
}

/** The sign part of a file name: the title's ASCII slug, else the video id. */
export const signSlug = (video) => asciiSlug(video.title) || String(video._id ?? video.id)

const pad2 = (value) => String(value).padStart(2, '0')

/** Phase 16.1: the archive's calendar is Pakistan's (ARCHIVE_TIMEZONE overrides it). */
export const DEFAULT_ARCHIVE_TIMEZONE = 'Asia/Karachi'

/**
 * The calendar day, YYYY-MM-DD, in `timeZone` (Phase 16.1; it was the UTC day, so a take
 * recorded between midnight and 05:00 in Pakistan carried yesterday's date). 'en-CA' formats
 * as YYYY-MM-DD.
 */
export const archiveDay = (date, timeZone = DEFAULT_ARCHIVE_TIMEZONE) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(date))

/** "<sign_slug>__take-01__2026-12-15.mp4". `ext` includes its dot. */
export function takeFileName({ slug, takeNumber, date, ext, timeZone }) {
  return `${slug}__take-${pad2(takeNumber)}__${archiveDay(date, timeZone)}${ext}`
}

/**
 * Where one take goes: the contributor folder (path relative to the archive root), the
 * category/sign folders under it, and the file name.
 */
export function archiveLocation({ user, video, category, takeNumber, date, ext, timeZone }) {
  const contributor = contributorFolderName(user)
  const categoryFolder = itemFolderName(category?.label, { videoTitle: video.title, id: category?._id ?? category?.id ?? video._id ?? video.id })
  const signFolder = itemFolderName(video.title, { videoTitle: video.title, id: video._id ?? video.id })
  const contributorPath = `${ARCHIVE_ROOT}/${contributor}`
  return {
    contributor,
    contributorPath,
    folder: `${contributorPath}/${categoryFolder}/${signFolder}`,
    fileName: takeFileName({ slug: signSlug(video), takeNumber, date, ext, timeZone }),
  }
}

/** The contributor folder named in an archive path (`commons/<folder>/...`), or null. */
export function contributorFolderOf(archivePath) {
  const [root, folder] = String(archivePath ?? '').split('/')
  return root === ARCHIVE_ROOT && folder ? folder : null
}

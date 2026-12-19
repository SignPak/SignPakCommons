import { CONSENT_VERSION, MAX_RECORDING_SECONDS, ROLES, SUBMISSION_SOURCES, TRIM_TOLERANCE_SECONDS, VIDEO_STATUS } from '../config/constants.js'
import { env } from '../config/env.js'
import { deletedAccountRepo, deletionLogRepo } from '../repositories/deletionRepo.js'
import { submissionRepo } from '../repositories/submissionRepo.js'
import { userRepo } from '../repositories/userRepo.js'
import { categoryRepo } from '../repositories/categoryRepo.js'
import { videoRepo } from '../repositories/videoRepo.js'
import { AppError, conflict, notFound, validationError } from '../utils/AppError.js'
import { archiveLocation, contributorFolderOf } from '../utils/archiveNames.js'
import { attemptCleanup } from '../utils/cleanup.js'
import { hashEmail } from '../utils/emailHash.js'
import { logger } from '../utils/logger.js'
import { removeQuietly, sniffVideo } from '../utils/files.js'
import { auditService } from './auditService.js'
import { probeVideo, withConvertedVideo } from './media/videoProcessing.js'
import { storageService } from './storage/index.js'

const cooling = (remainingMs) => conflict(`Wait ${Math.ceil(remainingMs / 1000)}s before recording this video again.`)

function assertTrimIsSane({ trimStart, trimEnd, duration }) {
  if (duration <= 0 || duration > MAX_RECORDING_SECONDS) throw validationError({ duration: `A recording must be between 0 and ${MAX_RECORDING_SECONDS} seconds.` })
  if (trimEnd <= trimStart) throw validationError({ trimEnd: 'The trim end must come after the trim start.' })
  if (trimEnd > duration + TRIM_TOLERANCE_SECONDS) throw validationError({ trimEnd: 'The trim end is past the end of the recording.' })
}

function assertConsent(user) {
  if (user.role === ROLES.USER && user.consent?.version !== CONSENT_VERSION) {
    throw new AppError(403, 'CONSENT_REQUIRED', 'Accept the consent notice before submitting a recording.')
  }
}

/** The published video (and its category) a submission is for, or 404. */
async function submittableVideo(videoId) {
  const video = await videoRepo.findById(videoId)
  if (!video || video.status !== VIDEO_STATUS.PUBLISHED || !video.category) throw notFound('That video is not available.')
  const category = await categoryRepo.findById(video.category)
  if (!category) throw notFound('That video category is not available.')
  return { video, category }
}

/**
 * Phase 16 (D2): the contributor's folder follows their name. If it was named differently last
 * time, that one folder is renamed (one files.update) before the upload, so their takes never
 * scatter over two folders. A failed rename is logged and the upload goes on.
 */
async function renameContributorFolder(user, name) {
  const stored = user.archiveFolder
  if (!stored?.id || !stored.name || stored.name === name) return
  try {
    if (await storageService.renameArchiveFolder(stored.id, name)) {
      await userRepo.setArchiveFolder(user._id, { id: stored.id, name })
      user.archiveFolder = { id: stored.id, name }
      logger.info({ userId: String(user._id) }, 'Renamed the contributor archive folder')
    }
  } catch (error) {
    logger.error({ err: error, userId: String(user._id), folderId: stored.id }, 'Could not rename the contributor archive folder')
  }
}

/** Phase 16 (D2): keeps the contributor folder's id on the user. Never fails the submission. */
async function rememberContributorFolder(user, location) {
  try {
    const id = await storageService.archiveFolderId(location.contributorPath)
    if (!id || (user.archiveFolder?.id === id && user.archiveFolder?.name === location.contributor)) return
    await userRepo.setArchiveFolder(user._id, { id, name: location.contributor })
  } catch (error) {
    logger.error({ err: error, userId: String(user._id) }, 'Could not record the contributor archive folder')
  }
}

/**
 * Claims the per-video cooldown, stores the file with `archive(folder, fileStem)` and writes the
 * submission. On any failure the stored file is removed and the cooldown released.
 *
 * Phase 16 (D1): commons/<Name (id6)>/<Category>/<Sign>/<sign_slug>__take-NN__YYYY-MM-DD.<ext>.
 * The take number is the highest this contributor has for the video plus one (older takes without
 * a number count by how many there are), so a deleted take's number is never used again. It can't
 * collide: the cooldown claimed first lets only one submission per (user, video) through at a time.
 */
async function storeSubmission(user, video, category, archive, fields) {
  const cooldownStartedAt = await submissionRepo.claimCooldown(user._id, video._id, env.SUBMISSION_COOLDOWN_MS)
  if (!cooldownStartedAt) throw cooling(await submissionRepo.cooldownRemaining(user._id, video._id))

  let recording
  try {
    const takeNumber = await submissionRepo.nextTakeNumber(user._id, video._id)
    const location = archiveLocation({ user, video, category, takeNumber, date: cooldownStartedAt, ext: '', timeZone: env.ARCHIVE_TIMEZONE })
    await renameContributorFolder(user, location.contributor)
    recording = await archive(location.folder, location.fileName)
    await rememberContributorFolder(user, location)
    return await submissionRepo.create({ user: user._id, video: video._id, ...fields, takeNumber, recording, cooldownStartedAt })
  } catch (error) {
    // B1: each step on its own, so a Drive failure here cannot leave the cooldown stuck,
    // and the contributor sees what actually went wrong, not the clean-up's error.
    await attemptCleanup('remove archived recording', () => storageService.remove(recording), { key: recording?.key })
    await attemptCleanup('release submission cooldown', () => submissionRepo.releaseCooldown(user._id, video._id))
    throw error
  }
}

const DAY_MS = 24 * 60 * 60 * 1000

/** B5: the export's columns, in order. No names, no emails; `userId` is the raw account id. */
export const EXPORT_COLUMNS = [
  'submissionId', 'userId', 'videoId', 'videoTitle', 'categoryId', 'categoryLabel',
  'driveFileId', 'archivePath', 'mimeType', 'size', 'duration',
  'trimStart', 'trimEnd', 'mirrored', 'submittedAt', 'storageDriver',
  // Phase 16 (D4): the take number in the file name, and the contributor folder ("Name (id6)",
  // read from archivePath; older paths show their old folder until the layout migration runs).
  'takeNumber', 'contributorFolder',
  // Phase 14: 'camera' (recorded in the browser) or 'upload' (an uploaded video file). Still last.
  'source',
]

/** Phase 16 (D4): the "by sign" export: sign → contributor → take → Drive link. */
export const BY_SIGN_COLUMNS = [
  'categoryLabel', 'videoTitle', 'videoId', 'contributorFolder', 'userId', 'takeNumber', 'submittedAt', 'submissionId', 'driveFileId', 'driveLink',
]

const DRIVE_DRIVERS = new Set(['gdrive', 'gdrive-archive'])
/** A link that opens the file in Google Drive (for the team, who have access), or null on disk. */
export const driveLink = (recording = {}) => (DRIVE_DRIVERS.has(recording.driver) && recording.key ? `https://drive.google.com/file/d/${encodeURIComponent(recording.key)}/view` : null)

/** One export row from a submission (a lean document) and the video and category maps. */
function exportRow(submission, videos, categories) {
  const video = videos.get(String(submission.video))
  const categoryId = video?.category ? String(video.category) : null
  const category = categoryId ? categories.get(categoryId) : null
  const recording = submission.recording || {}
  return {
    submissionId: String(submission._id),
    userId: String(submission.user),
    videoId: String(submission.video),
    videoTitle: video?.title ?? null,
    categoryId,
    categoryLabel: category?.label ?? null,
    driveFileId: recording.key ?? null,
    archivePath: recording.archivePath ?? null,
    mimeType: recording.mimeType ?? null,
    size: recording.size ?? null,
    duration: submission.duration,
    trimStart: submission.trimStart,
    trimEnd: submission.trimEnd,
    mirrored: Boolean(submission.mirrored),
    submittedAt: new Date(submission.createdAt).toISOString(),
    storageDriver: recording.driver ?? null,
    // Phase 16 (D4): in EXPORT_COLUMNS order, so the JSON keys match the CSV header.
    takeNumber: submission.takeNumber ?? null,
    contributorFolder: contributorFolderOf(recording.archivePath),
    source: submission.source ?? SUBMISSION_SOURCES.CAMERA,
  }
}

/** Phase 16 (D4): one row of the "by sign" export. */
function bySignRow(submission, videos, categories) {
  const row = exportRow(submission, videos, categories)
  return {
    categoryLabel: row.categoryLabel, videoTitle: row.videoTitle, videoId: row.videoId, contributorFolder: row.contributorFolder,
    userId: row.userId, takeNumber: row.takeNumber, submittedAt: row.submittedAt, submissionId: row.submissionId,
    driveFileId: row.driveFileId, driveLink: driveLink(submission.recording),
  }
}

/**
 * Phase 16 (D4): the "by sign" rows, one video at a time in library order (category, then the
 * video's order), each video's takes by contributor and then by time. Still a stream: one
 * database cursor per video, closed when that video is done or the export is abandoned.
 */
function bySignRows(filter, maps) {
  const categoryOrder = new Map([...maps.categories.keys()].map((id, index) => [id, index]))
  const videos = [...maps.videos.values()].sort((a, b) => (
    (categoryOrder.get(String(a.category)) ?? Infinity) - (categoryOrder.get(String(b.category)) ?? Infinity)
    || (a.order ?? 0) - (b.order ?? 0)
    || a.title.localeCompare(b.title)
  ))
  return (async function* rows() {
    for (const video of videos) {
      const cursor = submissionRepo.exportCursor({ $and: [filter, { video: video._id }] }, { user: 1, createdAt: 1, _id: 1 })
      try {
        for await (const submission of cursor) yield bySignRow(submission, maps.videos, maps.categories)
      } finally {
        await cursor.close()
      }
    }
  })()
}

async function lookupMaps() {
  const [videos, categories] = await Promise.all([videoRepo.titlesAndCategories(), categoryRepo.list()])
  return { videos: new Map(videos.map((video) => [video.id, video])), categories: new Map(categories.map((category) => [category.id, category])) }
}

/**
 * B5: the MongoDB filter for the admin list and the export. `to` is inclusive to the end of that
 * UTC day. A category becomes the ids of its videos (videos can move between categories, so this
 * is the video's current category).
 */
async function submissionFilter({ categoryId, videoId, userId, from, to } = {}) {
  const filter = {}
  if (userId) filter.user = userId
  if (categoryId) {
    const ids = await videoRepo.idsInCategory(categoryId)
    filter.video = { $in: videoId ? ids.filter((id) => id === videoId) : ids }
  } else if (videoId) filter.video = videoId
  if (from || to) {
    filter.createdAt = {}
    if (from) filter.createdAt.$gte = new Date(`${from}T00:00:00.000Z`)
    if (to) filter.createdAt.$lt = new Date(new Date(`${to}T00:00:00.000Z`).getTime() + DAY_MS)
  }
  return filter
}

export const submissionService = {
  /**
   * This is a data-collection tool, not a one-shot quiz: a contributor can submit a video
   * more than once, since more varied takes make better training data. What is not allowed
   * is two submissions for the same (user, video) back to back — SUBMISSION_COOLDOWN_MS
   * apart, enforced by atomically claiming a cooldown window (repositories/submissionRepo.js
   * #claimCooldown) before doing any of the expensive work (storage upload, DB write). A
   * submission is never updated: each recording, once in, stays exactly as submitted. The only
   * deletion is removeAllForUser below, an admin acting on a recording/data deletion request
   * (FR13.13, C3); it removes all of one contributor's recordings and logs that it did.
   */
  async create(user, input, upload) {
    assertConsent(user)
    if (!upload) throw validationError({ recording: 'Attach your recording.' })
    const kind = await sniffVideo(upload.path)
    if (!kind) throw validationError({ recording: 'That does not look like an MP4, WebM or MOV video.' })
    assertTrimIsSane(input)

    const { video, category } = await submittableVideo(input.videoId)
    return storeSubmission(user, video, category, async (folder, fileStem) => storageService.archive({
      tempPath: upload.path, originalName: upload.originalname, mimeType: kind.mimeType, ext: kind.ext,
      folder, fileName: `${fileStem}${kind.ext}`,
    }), {
      trimStart: input.trimStart, trimEnd: input.trimEnd, mirrored: input.mirrored, duration: input.duration,
      source: SUBMISSION_SOURCES.CAMERA,
    })
  },

  /**
   * Phase 14: an uploaded video file (POST /submissions/file), held to the same rules as a
   * recording (consent, cooldown, append-only). The file is probed first: it must be a real
   * video, at most MAX_RECORDING_SECONDS long, and the trim is checked against the probed length,
   * not one the client sends. It is then converted (videoProcessing.js: no sound, upright, short
   * side 720, no metadata) and only the converted MP4 is stored. Its original name is never kept.
   * The uploaded file and the converted one are deleted in every case, including when the client
   * goes away (`signal`).
   */
  async createFromFile(user, input, upload, { signal } = {}) {
    try {
      assertConsent(user)
      if (!upload) throw validationError({ video: 'Choose a video file to upload.' })
      const kind = await sniffVideo(upload.path)
      if (!kind) throw validationError({ video: 'That does not look like an MP4, MOV or WebM video.' })
      const probe = await probeVideo(upload.path, { signal })
      if (probe.duration > MAX_RECORDING_SECONDS + TRIM_TOLERANCE_SECONDS) {
        throw validationError({ video: `This video is longer than ${MAX_RECORDING_SECONDS / 60} minutes. Trim it, or choose a shorter one.` })
      }
      const duration = Math.min(probe.duration, MAX_RECORDING_SECONDS)
      const trimStart = input.trimStart ?? 0
      const trimEnd = input.trimEnd ?? duration
      assertTrimIsSane({ trimStart, trimEnd, duration })

      const { video, category } = await submittableVideo(input.videoId)
      return await storeSubmission(user, video, category, (folder, fileStem) => withConvertedVideo(upload.path, (converted) => storageService.archive({
        tempPath: converted, originalName: '', mimeType: 'video/mp4', ext: '.mp4', folder, fileName: `${fileStem}.mp4`,
      }), { signal }), {
        trimStart, trimEnd, mirrored: input.mirrored, duration, source: SUBMISSION_SOURCES.UPLOAD, selfDeclaredAt: new Date(),
      })
    } finally {
      await removeQuietly(upload?.path)
    }
  },

  /**
   * Contributors see their own submissions; admins see all of them, or only their own with
   * `mine` (B7: an admin's library). With `limit` the answer is one page,
   * `{ items, nextCursor, total }`; without it, the whole array as before.
   */
  async list(user, { mine = false, limit, cursor } = {}) {
    const isAdmin = user.role === ROLES.ADMIN
    const ownOnly = !isAdmin || mine
    const shape = (submission) => {
      const result = submission.toJSON()
      if (!isAdmin) delete result.archivePath
      return result
    }
    if (limit) {
      const page = await submissionRepo.page(ownOnly ? { user: user._id } : {}, { limit, cursor })
      return { ...page, items: page.items.map(shape) }
    }
    const submissions = await submissionRepo.list(ownOnly ? { userId: user._id } : {})
    return submissions.map(shape)
  },

  /**
   * B5: GET /admin/submissions. One page of the export rows, newest first, each with the
   * contributor's name for the admin table (the export itself never has names).
   */
  async adminPage({ limit, cursor, ...filters }) {
    const [page, maps] = await Promise.all([submissionRepo.page(await submissionFilter(filters), { limit, cursor }), lookupMaps()])
    const users = new Map((await userRepo.findManyByIds(page.items.map((item) => item.user))).map((user) => [user.id, user]))
    return {
      ...page,
      items: page.items.map((submission) => {
        const user = users.get(String(submission.user))
        return { ...exportRow(submission, maps.videos, maps.categories), contributorName: user ? `${user.firstName} ${user.surname}` : 'Deleted account' }
      }),
    }
  },

  /**
   * B5: the rows of GET /admin/submissions/export, as an async iterable read from a database
   * cursor, so an export of any size streams without being held in memory. Writes one
   * submissions.export activity entry.
   */
  async exportRows(filters, admin, { format, view = 'submissions' }) {
    const [filter, maps] = await Promise.all([submissionFilter(filters), lookupMaps()])
    await auditService.record({ actor: admin, action: 'submissions.export', targetType: 'submissions', meta: { format, ...(view === 'by-sign' ? { view } : {}), ...filters } })
    if (view === 'by-sign') return bySignRows(filter, maps)
    const cursor = submissionRepo.exportCursor(filter)
    return (async function* rows() {
      try {
        for await (const submission of cursor) yield exportRow(submission, maps.videos, maps.categories)
      } finally {
        // Runs when the export finishes, fails, or is abandoned (the client went away and
        // stream.pipeline closed the generator), so the MongoDB cursor never outlives it.
        await cursor.close()
      }
    })()
  },

  /** Admin: one page of a contributor's submissions (C3: what a deletion would remove). */
  async pageForUser(userId, { limit, cursor }) {
    const page = await submissionRepo.pageForUser(userId, { limit, cursor })
    return { ...page, items: page.items.map((submission) => submission.toJSON()) }
  },

  /**
   * Phase 16 (E3): an admin permanently deletes one submission (pre-launch test takes, for
   * example). `confirm` must repeat the id. The stored file goes first; if it can't be removed the
   * request fails (502) and the document is kept, so the pointer to the file is never lost. Writes
   * one submission.delete activity entry naming what was deleted.
   */
  async removeOne(id, admin, { confirm } = {}) {
    if (String(confirm) !== String(id)) throw validationError({ confirm: 'Type the submission ID to confirm.' })
    const submission = await submissionRepo.findById(id)
    if (!submission) throw notFound('That submission does not exist.')
    await storageService.remove(submission.recording)
    await submissionRepo.removeOne(submission._id)
    const video = await videoRepo.findById(submission.video).catch(() => null)
    await auditService.record({
      actor: admin, action: 'submission.delete', targetType: 'submission', targetId: String(submission._id),
      meta: {
        videoId: String(submission.video), title: video?.title ?? null, userId: String(submission.user),
        driveFileId: submission.recording?.key ?? null, archivePath: submission.recording?.archivePath ?? null, source: submission.source ?? SUBMISSION_SOURCES.CAMERA,
      },
    })
    return { deleted: 1, id: String(submission._id) }
  },

  /**
   * C3: deletes every recording of one contributor (a deletion request, FR13.13): each stored
   * file, then its Submission document, then the contributor's cooldowns, and writes a
   * DeletionLog. A file that can't be removed is reported and its document is kept, so the
   * pointer to it is never lost and running this again finishes the job. Works for an account
   * that no longer exists, because account deletion keeps the recordings.
   */
  async removeAllForUser(userId, admin, { requestMessageId = null } = {}) {
    const { deleted, failed } = await this.removeRecordings(userId, admin, { requestMessageId })
    return { deleted, failed }
  },

  /**
   * removeAllForUser, also returning the DeletionLog it wrote, so an account deletion can mark
   * it accountDeleted once the account is gone (userService.remove, Phase 7 item 5). The log is
   * always written with accountDeleted false. S7: one activity entry, recordings.delete.
   */
  async removeRecordings(userId, admin, { requestMessageId = null } = {}) {
    const [submissions, user] = await Promise.all([submissionRepo.allForUser(userId), userRepo.findById(userId)])
    const deletedAccount = user ? null : await deletedAccountRepo.latestForUser(userId)
    if (!submissions.length && !user && !deletedAccount) throw notFound('There is no contributor with that ID.')

    const removed = []
    const failed = []
    for (const submission of submissions) {
      try {
        await storageService.remove(submission.recording)
        removed.push(submission._id)
      } catch (error) {
        logger.error({ err: error, submissionId: String(submission._id) }, 'Could not delete a recording file')
        failed.push({ id: String(submission._id), reason: 'The file could not be deleted from storage. Try again.' })
      }
    }
    if (removed.length) await submissionRepo.removeMany(removed)
    await attemptCleanup('clear cooldowns of a deleted contributor', () => submissionRepo.clearCooldownsForUser(userId))

    const log = await deletionLogRepo.create({
      userId,
      emailHash: user ? hashEmail(user.email) : deletedAccount?.emailHash ?? null,
      deleted: removed.length,
      failed: failed.length,
      accountDeleted: false,
      requestMessageId,
      adminId: admin._id,
    })
    await auditService.record({
      actor: admin, action: 'recordings.delete', targetType: 'user', targetId: String(userId),
      meta: { deleted: removed.length, failed: failed.length, requestMessageId: requestMessageId ? String(requestMessageId) : null },
    })
    return { deleted: removed.length, failed, log }
  },

}

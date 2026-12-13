import { randomUUID } from 'node:crypto'
import multer from 'multer'
import { env } from '../config/env.js'
import { storageService } from '../services/storage/index.js'
import { validationError } from '../utils/AppError.js'

// Uploads land in a temp folder first. Services check the file's real type, then hand it to storage.
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, storageService.tempDir),
  filename: (req, file, cb) => cb(null, randomUUID()),
})

const allow = (rules) => (req, file, cb) => {
  const prefix = rules[file.fieldname]
  if (prefix === undefined) return cb(validationError({ [file.fieldname]: 'Unexpected file.' }))
  if (!file.mimetype.startsWith(prefix)) return cb(validationError({ [file.fieldname]: `Upload a ${prefix.replace('/', '')} file.` }))
  return cb(null, true)
}

/** Every MIME type starts with the empty string: the type is decided from the bytes later. */
const ANY_TYPE = ''

const build = ({ maxMb, rules, files }) => multer({
  storage,
  fileFilter: allow(rules),
  limits: { fileSize: maxMb * 1024 * 1024, files, fields: 20, fieldSize: 10 * 1024 },
})

/** Base video (+ optional poster image) for the admin library. */
export const videoUpload = build({ maxMb: env.MAX_VIDEO_UPLOAD_MB, rules: { video: 'video/', poster: 'image/' }, files: 2 })
  .fields([{ name: 'video', maxCount: 1 }, { name: 'poster', maxCount: 1 }])

/** Dedicated public demo video, managed separately from lesson videos. */
export const demoVideoUpload = build({ maxMb: env.MAX_VIDEO_UPLOAD_MB, rules: { video: 'video/' }, files: 1 }).single('video')

/** A contributor's recording. */
export const recordingUpload = build({ maxMb: env.MAX_RECORDING_UPLOAD_MB, rules: { recording: 'video/' }, files: 1 }).single('recording')

/**
 * Phase 14: a contributor's uploaded video file, converted on the server before it is stored, so
 * its own (larger) limit. Some phones label .mov files application/octet-stream, so any type is
 * let through here; the bytes (sniffVideo) and ffprobe decide what it is.
 */
export const videoFileUpload = build({ maxMb: env.MAX_FILE_UPLOAD_MB, rules: { video: ANY_TYPE }, files: 1 }).single('video')

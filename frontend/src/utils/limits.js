/** Client-side recording limits; the backend enforces the upload size independently. */
export const MAX_RECORDING_SECONDS = 600
const configuredMaxRecordingMb = Number(import.meta.env.VITE_MAX_RECORDING_UPLOAD_MB)
export const MAX_RECORDING_MB = Number.isFinite(configuredMaxRecordingMb) && configuredMaxRecordingMb > 0
  ? configuredMaxRecordingMb
  : 100
export const MAX_RECORDING_BYTES = MAX_RECORDING_MB * 1024 * 1024

/** Returns a reason when a recording exceeds a submission limit. */
export function recordingLimitProblem(recording) {
  if (recording?.duration > MAX_RECORDING_SECONDS) {
    return `Recordings can be at most ${MAX_RECORDING_SECONDS / 60} minutes. Record this video again with a shorter take.`
  }
  if (recording?.blob?.size > MAX_RECORDING_BYTES) {
    return `This recording is larger than the ${MAX_RECORDING_MB} MB upload limit. Record this video again with a shorter take.`
  }
  return ''
}

/**
 * Phase 14: a contributor may upload a video file instead of recording. The server converts it
 * (no sound, upright, short side 720, no metadata), so the file may be larger than a recording.
 * Keep VITE_MAX_FILE_UPLOAD_MB equal to the backend's MAX_FILE_UPLOAD_MB.
 */
const configuredMaxFileMb = Number(import.meta.env.VITE_MAX_FILE_UPLOAD_MB)
export const MAX_FILE_UPLOAD_MB = Number.isFinite(configuredMaxFileMb) && configuredMaxFileMb > 0 ? configuredMaxFileMb : 300
export const MAX_FILE_UPLOAD_BYTES = MAX_FILE_UPLOAD_MB * 1024 * 1024
/** What the file picker offers. Some phones label .mov files oddly, so video/* is offered too. */
export const ACCEPTED_VIDEO_FILES = 'video/mp4,video/quicktime,video/webm,video/*'
/** Above this, the editor suggests Wi-Fi and the upload shows the time left. */
export const LARGE_FILE_BYTES = 50 * 1024 * 1024

const VIDEO_TYPES = new Set(['video/mp4', 'video/quicktime', 'video/webm'])
const VIDEO_EXTENSIONS = /\.(mp4|m4v|mov|webm)$/i

/** Rounded up, so a file just over the limit never reads as the limit itself. */
export const formatMegabytes = (bytes) => `${Math.max(1, Math.ceil(bytes / (1024 * 1024)))} MB`

/** Returns a reason when a chosen file cannot be uploaded: its type or its size. */
export function videoFileProblem(file) {
  if (!file) return 'Choose a video file.'
  const typeOk = VIDEO_TYPES.has(file.type) || ((!file.type || file.type === 'application/octet-stream' || file.type.startsWith('video/')) && VIDEO_EXTENSIONS.test(file.name || ''))
  if (!typeOk) return 'Choose an MP4, MOV or WebM video file.'
  if (file.size > MAX_FILE_UPLOAD_BYTES) return `This file is ${formatMegabytes(file.size)}. Video files can be at most ${MAX_FILE_UPLOAD_MB} MB. Trim it on your phone first, or record in the browser instead.`
  if (file.size === 0) return 'This file is empty. Choose another video.'
  return ''
}

/** Returns a reason when a video file's length (in seconds, if the browser could read it) is too long. */
export function videoLengthProblem(duration) {
  if (Number.isFinite(duration) && duration > MAX_RECORDING_SECONDS + 0.5) {
    return `This video is ${Math.ceil(duration / 60)} minutes long. Videos can be at most ${MAX_RECORDING_SECONDS / 60} minutes. Trim it on your phone first, or choose a shorter one.`
  }
  return ''
}

/** Returns a reason when a take (a recording or an uploaded file) exceeds a submission limit. */
export function submissionLimitProblem(take) {
  if (take?.source !== 'upload') return recordingLimitProblem(take)
  if (take.blob?.size > MAX_FILE_UPLOAD_BYTES) return `This file is larger than the ${MAX_FILE_UPLOAD_MB} MB limit.`
  return videoLengthProblem(take.duration)
}

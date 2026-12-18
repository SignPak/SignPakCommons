import mongoose from 'mongoose'
import { SUBMISSION_SOURCES, SUBMISSION_SOURCE_LIST } from '../config/constants.js'
import { jsonOptions } from '../utils/mongoose.js'
import { storedFileSchema } from './storedFile.js'

const submissionSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  video: { type: mongoose.Schema.Types.ObjectId, ref: 'Video', required: true },
  trimStart: { type: Number, required: true, min: 0 },
  trimEnd: { type: Number, required: true, min: 0 },
  mirrored: { type: Boolean, default: false },
  duration: { type: Number, required: true, min: 0 },
  recording: { type: storedFileSchema, required: true },
  cooldownStartedAt: { type: Date },
  // Phase 14: recorded in the browser ('camera') or an uploaded video file ('upload'). Older
  // submissions are backfilled to 'camera' at startup. The uploaded file's name is never kept.
  source: { type: String, enum: SUBMISSION_SOURCE_LIST, default: SUBMISSION_SOURCES.CAMERA },
  // When the contributor declared, for an uploaded file, that it shows them signing and that
  // they recorded it themselves.
  selfDeclaredAt: { type: Date },
  // Phase 16 (D1): this contributor's take number for this video (1, 2, …), as in the file name.
  // Older submissions get theirs from scripts/migrateDriveLayout.js.
  takeNumber: { type: Number, min: 1 },
}, {
  timestamps: true,
  toJSON: jsonOptions((doc, ret) => {
    ret.userId = String(ret.user)
    ret.videoId = String(ret.video)
    ret.submittedAt = ret.createdAt
    ret.cooldownStartedAt = ret.cooldownStartedAt || ret.createdAt
    ret.size = ret.recording?.size ?? 0
    ret.mimeType = ret.recording?.mimeType
    ret.archivePath = ret.recording?.archivePath ?? null
    ret.source = ret.source ?? SUBMISSION_SOURCES.CAMERA
    for (const key of ['user', 'video', 'recording', 'createdAt', 'updatedAt']) delete ret[key]
    return ret
  }),
})

// Not unique: a contributor may submit the same video more than once over time (see
// SubmissionCooldown for what actually stops two submissions from landing back to back).
// Compound, not just on (user, video), because the cooldown check's only query is
// "this user's most recent submission for this video", sorted by time.
submissionSchema.index({ user: 1, video: 1, createdAt: -1 })
submissionSchema.index({ createdAt: -1 })

export const Submission = mongoose.model('Submission', submissionSchema)

import { z } from 'zod'
import { booleanField, objectId } from './common.js'

const seconds = (label) => z.coerce.number({ error: `${label} must be a number of seconds.` }).min(0, `${label} cannot be negative.`)

export const createSubmissionSchema = z.object({
  videoId: objectId('video'),
  trimStart: seconds('Trim start'),
  trimEnd: seconds('Trim end'),
  mirrored: booleanField.default(false),
  duration: seconds('Duration'),
})

// Phase 14: POST /submissions/file, an uploaded video file. The length is not taken from the
// client: the server probes the file. Without trimEnd the whole video is kept. selfRecorded must
// be exactly "true": the contributor declares the video shows them signing, recorded by them.
export const createFileSubmissionSchema = z.object({
  videoId: objectId('video'),
  trimStart: seconds('Trim start').default(0),
  trimEnd: seconds('Trim end').optional(),
  mirrored: booleanField.default(false),
  selfRecorded: z.literal('true', { error: 'Confirm that this video shows you signing and that you recorded it yourself.' }),
})

// B7: GET /submissions. `mine` lets an admin ask for only their own (their library); `limit`
// (and `cursor`) give one page, `{ items, nextCursor, total }`, instead of the whole array.
export const listSubmissionsQuerySchema = z.object({
  mine: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: objectId('cursor').optional(),
})

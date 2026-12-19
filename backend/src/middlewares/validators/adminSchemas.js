import { isIP } from 'node:net'
import { z } from 'zod'
import { AUDIT_ACTIONS } from '../../config/constants.js'
import { emailField, objectId } from './common.js'

export const updateUserStatusSchema = z.object({
  status: z.enum(['active', 'suspended']),
  reason: z.string().trim().max(500, 'Keep the reason under 500 characters.').optional().default(''),
})

export const accessRestrictionSchema = z.object({
  type: z.enum(['ip', 'device']),
  value: z.string().trim().min(1, 'Enter an IP address or device ID.').max(128),
  reason: z.string().trim().max(500, 'Keep the reason under 500 characters.').optional().default(''),
}).superRefine(({ type, value }, context) => {
  const valid = type === 'ip' ? isIP(value) !== 0 : /^[A-Za-z0-9._:-]{16,128}$/.test(value)
  if (!valid) context.addIssue({ code: 'custom', path: ['value'], message: type === 'ip' ? 'Enter a valid IPv4 or IPv6 address.' : 'Enter a valid device ID.' })
})

// Query strings carry booleans as "true"/"false"; anything else is invalid.
const queryBoolean = z.enum(['true', 'false']).transform((value) => value === 'true')

// C3: a contributor's submissions, a page at a time (cursor = the last _id of the previous page).
export const userSubmissionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: objectId('cursor').optional(),
})

// C3: the contact message the deletion answers, when there is one (kept in the DeletionLog).
export const removeSubmissionsQuerySchema = z.object({
  requestMessageId: objectId('message ID').optional(),
})

// Phase 16 (E3): DELETE /admin/submissions/:id?confirm=<the same id>. The id is typed twice, so a
// mistaken or replayed call with only the path can never delete a submission.
export const removeSubmissionQuerySchema = z.object({
  confirm: objectId('confirmation'),
})

// C3: DELETE /admin/users/:id?withRecordings=true also deletes the recordings.
export const removeUserQuerySchema = z.object({
  withRecordings: queryBoolean.optional().default(false),
})

export const messagesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  topic: z.enum(['general', 'partnership', 'recording-deletion']).optional(),
  status: z.enum(['open', 'done', 'rejected']).optional(),
  verified: queryBoolean.optional(),
})

export const messageStatusSchema = z.object({
  status: z.enum(['open', 'done', 'rejected'], { error: 'Choose open, done or rejected.' }),
})

// C3: look up by message (what the admin page uses, so no email appears in a URL) or by email.
export const deletionLookupQuerySchema = z.object({
  email: emailField.optional(),
  messageId: objectId('message ID').optional(),
}).refine((query) => Boolean(query.email) !== Boolean(query.messageId), {
  path: ['email'],
  message: 'Give either an email address or a message ID.',
})

// B5: the admin submissions list and the export share these filters. Dates are YYYY-MM-DD (UTC).
const submissionFilters = {
  categoryId: objectId('category').optional(),
  videoId: objectId('video').optional(),
  userId: objectId('contributor').optional(),
  from: z.iso.date('Use a date like 2026-11-22.').optional(),
  to: z.iso.date('Use a date like 2026-11-22.').optional(),
}
const fromBeforeTo = (query, context) => {
  if (query.from && query.to && query.from > query.to) context.addIssue({ code: 'custom', path: ['to'], message: 'The end date must be on or after the start date.' })
}

export const adminSubmissionsQuerySchema = z.object({
  ...submissionFilters,
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: objectId('cursor').optional(),
}).superRefine(fromBeforeTo)

export const exportSubmissionsQuerySchema = z.object({
  ...submissionFilters,
  format: z.enum(['csv', 'json'], { error: 'Choose csv or json.' }),
  // Phase 16 (D4): "by-sign" lists sign → contributor → take → Drive link, for the ML team.
  view: z.enum(['submissions', 'by-sign'], { error: 'Choose submissions or by-sign.' }).optional().default('submissions'),
}).superRefine(fromBeforeTo)

// B7: GET /admin/users pages only when `limit` is given; without it, the full array as before.
export const usersQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: objectId('cursor').optional(),
  role: z.enum(['user', 'admin']).optional(),
  q: z.string().trim().max(100).optional(),
})

// S7: the activity log, a page at a time, filtered by admin ("system" for the startup sync) and action.
export const auditQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  actor: z.union([z.literal('system'), objectId('admin')]).optional(),
  action: z.enum(AUDIT_ACTIONS, { error: 'That is not a known action.' }).optional(),
})

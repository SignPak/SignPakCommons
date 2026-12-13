import { Router } from 'express'
import { submissionController } from '../controllers/submissionController.js'
import { ROLES } from '../config/constants.js'
import { authenticate } from '../middlewares/authenticate.js'
import { uploadLimiter } from '../middlewares/rateLimiter.js'
import { requireRole } from '../middlewares/requireRole.js'
import { recordingUpload, videoFileUpload } from '../middlewares/upload.js'
import { validate } from '../middlewares/validate.js'
import { createFileSubmissionSchema, createSubmissionSchema, listSubmissionsQuerySchema } from '../middlewares/validators/submissionSchemas.js'

const router = Router()

router.use(authenticate)
router.get('/', validate({ query: listSubmissionsQuerySchema }), submissionController.list)
router.post('/', uploadLimiter, recordingUpload, validate({ body: createSubmissionSchema }), submissionController.create)
// Phase 14: an uploaded video file instead of a recording. Contributors only; the role is
// checked before the file is received.
router.post('/file', requireRole(ROLES.USER), uploadLimiter, videoFileUpload, validate({ body: createFileSubmissionSchema }), submissionController.createFromFile)

// No read, PATCH, or DELETE route exists: archived submissions are append-only.

export default router

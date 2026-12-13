import { submissionService } from '../services/submissionService.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { created, ok } from '../utils/response.js'

export const submissionController = {
  create: asyncHandler(async (req, res) => created(res, await submissionService.create(req.user, req.body, req.file))),
  /** Phase 14: if the client goes away while the file is converted, ffmpeg is stopped. */
  createFromFile: asyncHandler(async (req, res) => {
    const controller = new AbortController()
    const onClose = () => { if (!res.writableFinished) controller.abort() }
    res.on('close', onClose)
    try {
      return created(res, await submissionService.createFromFile(req.user, req.body, req.file, { signal: controller.signal }))
    } finally {
      res.off('close', onClose)
    }
  }),
  list: asyncHandler(async (req, res) => ok(res, await submissionService.list(req.user, req.query))),
}

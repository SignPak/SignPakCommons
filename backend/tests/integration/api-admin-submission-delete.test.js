import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { recordingForm, videoForm } from '../support/helpers.js'
import { useApiContext } from '../support/apiContext.js'
import { createFakeDriveDriver } from '../support/fakeDriveDriver.js'

/**
 * Phase 16 (E3): an admin permanently deletes one submission and its Drive file (the pre-launch
 * test takes), through the real HTTP stack with the in-memory Drive stand-in.
 */

const getContext = useApiContext({ after })
const primary = createFakeDriveDriver({ name: 'gdrive' })
const archive = createFakeDriveDriver({ name: 'gdrive-archive' })
let admin, contributor, video, mongoose
let restoreStorage = () => {}
after(() => restoreStorage())

const submitOne = async () => {
  const res = await contributor.upload('/submissions', recordingForm({ videoId: video.id, trimStart: '0', trimEnd: '2', duration: '3', mirrored: 'false' }))
  assert.equal(res.status, 201, JSON.stringify(res.body))
  // The next take of the same video waits for the cooldown; clear it so each test can submit.
  await mongoose.models.SubmissionCooldown.deleteMany({})
  return res.body.data
}

before(async () => {
  const { routeStorageForTests } = await import('../../src/services/storage/index.js')
  restoreStorage = routeStorageForTests({ primary, archive })
  ;({ admin, contributor, mongoose } = await getContext())
  const category = (await admin.post('/categories', { label: 'Tests', tone: 'blue' })).body.data
  video = (await admin.upload('/videos', videoForm({ title: 'Delete me', categoryId: category.id, durationSec: '3' }))).body.data
})

describe('E3: DELETE /admin/submissions/:id', () => {
  test('E3: deletes the submission and its Drive file, and writes a submission.delete entry naming them', async () => {
    const submission = await submitOne()
    const stored = await mongoose.models.Submission.findById(submission.id).lean()
    assert.ok(archive.files.has(stored.recording.key), 'the file is in Drive first')

    const res = await admin.delete(`/admin/submissions/${submission.id}?confirm=${submission.id}`)
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.deepEqual(res.body.data, { deleted: 1, id: submission.id })
    assert.equal(await mongoose.models.Submission.countDocuments({ _id: submission.id }), 0)
    assert.equal(archive.files.has(stored.recording.key), false, 'the Drive file is gone')

    const audit = await admin.get('/admin/audit?action=submission.delete')
    const entry = audit.body.data.entries.find((item) => item.targetId === submission.id)
    assert.ok(entry, 'one activity entry')
    assert.equal(entry.targetType, 'submission')
    assert.equal(entry.meta.videoId, video.id)
    assert.equal(entry.meta.title, 'Delete me')
    assert.equal(entry.meta.driveFileId, stored.recording.key)
    assert.equal(entry.meta.archivePath, stored.recording.archivePath)
  })

  test('E3: without the confirmation, or with a different id, nothing is deleted (422)', async () => {
    const submission = await submitOne()
    for (const query of ['', `?confirm=${'0'.repeat(24)}`, '?confirm=yes']) {
      const res = await admin.delete(`/admin/submissions/${submission.id}${query}`)
      assert.equal(res.status, 422, `${query}: ${JSON.stringify(res.body)}`)
    }
    assert.equal(await mongoose.models.Submission.countDocuments({ _id: submission.id }), 1)
  })

  test('E3: a Drive failure keeps the submission (502), so the pointer to the file is not lost', async () => {
    const submission = await submitOne()
    archive.failOn.remove = true
    const res = await admin.delete(`/admin/submissions/${submission.id}?confirm=${submission.id}`)
    assert.equal(res.status, 502, JSON.stringify(res.body))
    assert.equal(await mongoose.models.Submission.countDocuments({ _id: submission.id }), 1)
    const retry = await admin.delete(`/admin/submissions/${submission.id}?confirm=${submission.id}`)
    assert.equal(retry.status, 200, 'running it again finishes the job')
  })

  test('E3: an unknown submission is 404, and contributors cannot delete (403)', async () => {
    const unknown = '0123456789abcdef01234567'
    assert.equal((await admin.delete(`/admin/submissions/${unknown}?confirm=${unknown}`)).status, 404)
    const submission = await submitOne()
    const res = await contributor.delete(`/admin/submissions/${submission.id}?confirm=${submission.id}`)
    assert.equal(res.status, 403)
    assert.equal(await mongoose.models.Submission.countDocuments({ _id: submission.id }), 1)
  })
})

import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import { recordingForm, videoForm } from '../support/helpers.js'
import { useApiContext } from '../support/apiContext.js'
import { createFakeDriveDriver } from '../support/fakeDriveDriver.js'

/**
 * Phase 16.1, item 1: a deleted account's name does not stay on Drive. The recordings stay (C3),
 * but the contributor folder "<First Surname> (<id6>)" becomes "Deleted contributor (<id6>)",
 * whether the contributor deletes their own account or an admin does. When an admin deletes the
 * recordings too, the emptied folder is removed. A rename that fails never stops the deletion: it
 * is logged with the folder id only, and written to the activity log for an admin to fix by hand.
 */

const getContext = useApiContext({ after })
const primary = createFakeDriveDriver({ name: 'gdrive' })
const archive = createFakeDriveDriver({ name: 'gdrive-archive' })
let admin, mongoose, createVerifiedUser, logger, category, video
let restoreStorage = () => {}
after(() => restoreStorage())

const id6 = (id) => String(id).slice(-6)
let counter = 0

/** A fresh contributor with one take stored, so their folder exists on the fake Drive. */
async function contributorWithTake() {
  counter += 1
  const email = `nadia${counter}@example.com`
  const client = await createVerifiedUser({ firstName: 'Nadia', surname: `Qureshi${'x'.repeat(counter)}`, email })
  const res = await client.upload('/submissions', recordingForm({ videoId: video.id, trimStart: '0', trimEnd: '2', duration: '3', mirrored: 'false' }))
  assert.equal(res.status, 201, JSON.stringify(res.body))
  const user = await mongoose.models.User.findOne({ email }).lean()
  assert.ok(user.archiveFolder?.id, 'the folder id is kept on the user')
  assert.match(user.archiveFolder.name, /^Nadia Qureshi/)
  return { client, user, submissionId: res.body.data.id }
}

const folderNames = () => archive.listFolders('commons')

before(async () => {
  const { routeStorageForTests } = await import('../../src/services/storage/index.js')
  restoreStorage = routeStorageForTests({ primary, archive })
  ;({ admin, mongoose, createVerifiedUser } = await getContext())
  ;({ logger } = await import('../../src/utils/logger.js'))
  category = (await admin.post('/categories', { label: 'Family', tone: 'blue' })).body.data
  video = (await admin.upload('/videos', videoForm({ title: 'Mother', categoryId: category.id, durationSec: '3' }))).body.data
})

beforeEach(async () => {
  await mongoose.models.SubmissionCooldown.deleteMany({})
  archive.failOn.rename = null
})

describe('Phase 16.1: a deleted account leaves no name on Drive', () => {
  test('X1: deleting your own account renames your folder to "Deleted contributor (<id6>)" and keeps the recording', async () => {
    const { client, user, submissionId } = await contributorWithTake()
    const { key } = (await mongoose.models.Submission.findById(submissionId).lean()).recording
    assert.equal((await client.delete('/users/me', { json: { password: 'password1' } })).status, 204)

    const names = await folderNames()
    assert.ok(names.includes(`Deleted contributor (${id6(user._id)})`), names.join(', '))
    assert.equal(names.some((name) => name.startsWith(user.archiveFolder.name)), false, 'the name is gone')
    assert.equal(archive.folders.get(`/commons/Deleted contributor (${id6(user._id)})`), user.archiveFolder.id, 'the same folder, renamed')
    assert.ok(archive.files.get(key), 'the recording stays (C3)')
    assert.equal(await mongoose.models.User.countDocuments({ _id: user._id }), 0)

    // The stored path follows the folder, so the export names no one either.
    const stored = (await mongoose.models.Submission.findById(submissionId).lean()).recording.archivePath
    assert.ok(stored.startsWith(`commons/Deleted contributor (${id6(user._id)})/`), stored)
    const exported = (await admin.get(`/admin/submissions/export?format=json&videoId=${video.id}`)).body
    const row = exported.find((item) => item.submissionId === submissionId)
    assert.equal(row.contributorFolder, `Deleted contributor (${id6(user._id)})`)
    assert.doesNotMatch(JSON.stringify(row), /Nadia|Qureshi/)
  })

  test('X2: an admin deleting the account (recordings kept) renames the folder too', async () => {
    const { user } = await contributorWithTake()
    assert.equal((await admin.delete(`/admin/users/${user._id}`)).status, 204)
    const names = await folderNames()
    assert.ok(names.includes(`Deleted contributor (${id6(user._id)})`), names.join(', '))
    assert.equal(names.includes(user.archiveFolder.name), false)
  })

  test('X3: an admin deleting the account with its recordings removes the emptied folder', async () => {
    const { user } = await contributorWithTake()
    assert.equal((await admin.delete(`/admin/users/${user._id}?withRecordings=true`)).status, 204)
    const names = await folderNames()
    assert.equal(names.includes(user.archiveFolder.name), false, 'no folder with the name')
    assert.equal(names.includes(`Deleted contributor (${id6(user._id)})`), false, 'and none left to rename')
    assert.equal(archive.folders.get(`/commons/${user.archiveFolder.name}`), undefined)
  })

  test('X4: a rename that fails still deletes the account, logs the folder id (no name) and adds an activity entry', async (t) => {
    const { client, user } = await contributorWithTake()
    const errors = []
    t.mock.method(logger, 'error', (fields, message) => { errors.push({ fields, message }) })
    archive.failOn.rename = new Error('Drive is down')

    assert.equal((await client.delete('/users/me', { json: { password: 'password1' } })).status, 204)
    assert.equal(await mongoose.models.User.countDocuments({ _id: user._id }), 0, 'the account is deleted anyway')

    const logged = errors.find((entry) => /rename a deleted contributor/.test(entry.message))
    assert.ok(logged, 'the failure is logged')
    assert.equal(logged.fields.folderId, user.archiveFolder.id)
    assert.doesNotMatch(JSON.stringify(logged.fields, (key, value) => (key === 'err' ? undefined : value)), /Nadia|Qureshi/, 'no name in the log')

    const entry = await mongoose.models.AuditLog.findOne({ action: 'archive.rename_failed', targetId: String(user._id) }).lean()
    assert.ok(entry, 'an activity entry for an admin')
    assert.deepEqual(entry.meta, { folderId: user.archiveFolder.id, renameTo: `Deleted contributor (${id6(user._id)})` })
    assert.ok((await folderNames()).includes(user.archiveFolder.name), 'the folder still has the name, for the admin to rename')
    const stored = await mongoose.models.Submission.find({ user: user._id }).lean()
    assert.ok(stored.every((item) => item.recording.archivePath.startsWith(`commons/${user.archiveFolder.name}/`)), 'paths still match Drive')
  })
})

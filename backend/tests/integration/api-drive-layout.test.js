import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Writable } from 'node:stream'
import { after, before, beforeEach, describe, test } from 'node:test'
import { recordingForm, videoForm } from '../support/helpers.js'
import { useApiContext } from '../support/apiContext.js'
import { createFakeDriveDriver } from '../support/fakeDriveDriver.js'

/**
 * Phase 16 (D): the archive layout on Drive, through the real HTTP stack with the in-memory Drive
 * stand-in: commons/<Name (id6)>/<Category>/<Sign>/<sign_slug>__take-NN__YYYY-MM-DD.<ext>, the
 * contributor folder kept on the user and renamed with their name, the export's new columns and
 * the "by sign" view, and the migration of the old layout (scripts/migrateDriveLayout.js).
 */

const getContext = useApiContext({ after })
const primary = createFakeDriveDriver({ name: 'gdrive' })
const archive = createFakeDriveDriver({ name: 'gdrive-archive' })
let admin, contributor, mongoose, sara, greetings, hello, urduOnly
let restoreStorage = () => {}
after(() => restoreStorage())

// Phase 16.1: take file names carry the day in Pakistan (ARCHIVE_TIMEZONE, Asia/Karachi by default).
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date())
const id6 = (id) => String(id).slice(-6)
const clearCooldowns = () => mongoose.models.SubmissionCooldown.deleteMany({})
const submit = async (video) => {
  const res = await contributor.upload('/submissions', recordingForm({ videoId: video.id, trimStart: '0', trimEnd: '2', duration: '3', mirrored: 'false' }))
  assert.equal(res.status, 201, JSON.stringify(res.body))
  await clearCooldowns()
  return mongoose.models.Submission.findById(res.body.data.id).lean()
}
const pathOf = (file) => `${file.folder}/${file.fileName}`

before(async () => {
  const { routeStorageForTests } = await import('../../src/services/storage/index.js')
  restoreStorage = routeStorageForTests({ primary, archive })
  ;({ admin, contributor, mongoose } = await getContext())
  sara = await mongoose.models.User.findOne({ email: 'sara@example.com' }).lean()
  greetings = (await admin.post('/categories', { label: 'Greetings: "Daily"', tone: 'blue' })).body.data
  const make = async (title) => (await admin.upload('/videos', videoForm({ title, categoryId: greetings.id, durationSec: '3' }))).body.data
  hello = await make('Good Morning')
  urduOnly = await make('صبح بخیر')
})

beforeEach(async () => {
  await mongoose.models.Submission.deleteMany({})
  await clearCooldowns()
  await mongoose.models.User.updateOne({ _id: sara._id }, { $set: { firstName: 'Sara', surname: 'Ahmed', archiveFolder: { id: null, name: null } } })
  archive.reset()
})

describe('D1/D2: where a new take is stored', () => {
  test('D1: commons/<Name (id6)>/<Category>/<Sign>/<slug>__take-NN__<date>, with readable folder names and take numbers', async () => {
    const first = await submit(hello)
    const second = await submit(hello)
    const contributorFolder = `Sara Ahmed (${id6(sara._id)})`
    const folder = `commons/${contributorFolder}/Greetings Daily/Good Morning`
    assert.equal(first.recording.archivePath, `${folder}/good_morning__take-01__${today()}.webm`)
    assert.equal(second.recording.archivePath, `${folder}/good_morning__take-02__${today()}.webm`)
    assert.deepEqual([first.takeNumber, second.takeNumber], [1, 2])
    assert.equal(pathOf(archive.files.get(second.recording.key)), second.recording.archivePath, 'the Drive file is where archivePath says')
    // One person's takes share one top folder: no <userId>_<n> folders any more.
    const tops = await archive.listFolders('commons')
    assert.deepEqual(tops, [contributorFolder])
  })

  test('D1: an Urdu-only sign title keeps its folder name, and the file name falls back to the video id', async () => {
    const take = await submit(urduOnly)
    assert.match(take.recording.archivePath, new RegExp(`/صبح بخیر/${urduOnly.id}__take-01__\\d{4}-\\d{2}-\\d{2}\\.webm$`))
    assert.doesNotMatch(take.recording.archivePath, /untitled/)
  })

  test('D2: the contributor folder id is kept on the user, and a new name renames that one folder', async () => {
    const first = await submit(hello)
    const stored = (await mongoose.models.User.findById(sara._id).lean()).archiveFolder
    assert.equal(stored.name, `Sara Ahmed (${id6(sara._id)})`)
    assert.equal(stored.id, archive.folders.get(`/commons/${stored.name}`))

    await mongoose.models.User.updateOne({ _id: sara._id }, { $set: { surname: 'Malik' } })
    const second = await submit(hello)
    const renamed = `Sara Malik (${id6(sara._id)})`
    assert.equal(archive.calls.rename, 1, 'one rename')
    assert.deepEqual(await archive.listFolders('commons'), [renamed], 'still one folder, now with the new name')
    assert.equal((await mongoose.models.User.findById(sara._id).lean()).archiveFolder.id, stored.id, 'the same folder')
    assert.ok(second.recording.archivePath.startsWith(`commons/${renamed}/`))
    assert.ok(archive.files.get(first.recording.key).folder.startsWith(`commons/${renamed}/`), 'the earlier take moved with the folder')
  })

  test('D2: a failed rename is logged and the take is still stored', async () => {
    await submit(hello)
    await mongoose.models.User.updateOne({ _id: sara._id }, { $set: { firstName: 'Zara' } })
    archive.failOn.rename = true
    const take = await submit(hello)
    assert.ok(take, 'the submission was accepted')
    assert.equal(take.takeNumber, 2)
  })

  test('D1: a take number is never used twice: takes 1 and 2, take 1 deleted, the next take is 3', async () => {
    const first = await submit(hello)
    const second = await submit(hello)
    assert.deepEqual([first.takeNumber, second.takeNumber], [1, 2])
    const removed = await admin.delete(`/admin/submissions/${first._id}?confirm=${first._id}`)
    assert.equal(removed.status, 200, JSON.stringify(removed.body))
    assert.equal(await mongoose.models.Submission.countDocuments({ user: sara._id, video: hello.id }), 1)

    const third = await submit(hello)
    assert.equal(third.takeNumber, 3, 'not 2 again (the count would give 2)')
    assert.match(third.recording.archivePath, /\/good_morning__take-03__\d{4}-\d{2}-\d{2}\.webm$/)
    // And after deleting the newest one, the number still goes up from the highest left.
    const removedThird = await admin.delete(`/admin/submissions/${third._id}?confirm=${third._id}`)
    assert.equal(removedThird.status, 200)
    assert.equal((await submit(hello)).takeNumber, 3, 'take 2 is the highest left, so 3')
  })

  test('D1: older takes without a number count by how many there are', async () => {
    await mongoose.models.Submission.create([1, 2].map((n) => ({
      user: sara._id, video: hello.id, trimStart: 0, trimEnd: 2, duration: 3, source: 'camera',
      recording: { driver: 'gdrive-archive', key: `old-${n}`, mimeType: 'video/webm', size: 6 },
    })))
    assert.equal((await submit(hello)).takeNumber, 3)
  })

  test('D1: the user\'s archive folder is never sent to the browser', async () => {
    await submit(hello)
    const me = await contributor.get('/users/me')
    assert.equal('archiveFolder' in me.body.data, false)
  })
})

describe('D4: the export', () => {
  test('D4: takeNumber and contributorFolder are export columns, and archivePath is the new path', async () => {
    const take = await submit(hello)
    const res = await admin.get('/admin/submissions/export?format=json')
    assert.equal(res.status, 200)
    const row = res.body.find((item) => item.submissionId === String(take._id))
    assert.equal(row.takeNumber, 1)
    assert.equal(row.contributorFolder, `Sara Ahmed (${id6(sara._id)})`)
    assert.equal(row.archivePath, take.recording.archivePath)
  })

  test('D4: the "by sign" CSV lists sign → contributor → take → Drive link, grouped by sign', async () => {
    await submit(urduOnly)
    const one = await submit(hello)
    const two = await submit(hello)
    const res = await admin.get('/admin/submissions/export?format=csv&view=by-sign')
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-disposition'), /signpak-by-sign-\d{4}-\d{2}-\d{2}\.csv/)
    const lines = res.body.replace(/^﻿/, '').trim().split('\r\n')
    assert.equal(lines[0], 'categoryLabel,videoTitle,videoId,contributorFolder,userId,takeNumber,submittedAt,submissionId,driveFileId,driveLink')
    const rows = lines.slice(1).map((line) => line.split(','))
    assert.deepEqual(rows.map((row) => row[1]), ['Good Morning', 'Good Morning', 'صبح بخیر'], 'in library order, each sign\'s takes together')
    assert.deepEqual(rows.slice(0, 2).map((row) => row[5]), ['1', '2'])
    assert.equal(rows[0][7], String(one._id))
    assert.equal(rows[1][9], `https://drive.google.com/file/d/${two.recording.key}/view`)
    assert.ok(!res.body.includes('sara@example.com'), 'no email addresses')
  })

  test('D4: an unknown view is refused', async () => {
    const res = await admin.get('/admin/submissions/export?format=csv&view=everything')
    assert.equal(res.status, 422)
  })
})

describe('D3: migrating the old layout (scripts/migrateDriveLayout.js)', () => {
  const sink = () => {
    let text = ''
    return { stream: new Writable({ write(chunk, _encoding, done) { text += chunk; done() } }), text: () => text }
  }

  /** Stores a take the way Phase 15 did: commons/<userId>_<n>/<category_slug>/<video_slug>/<video_slug>.webm. */
  async function oldTake(video, sequence, createdAt) {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'signpak-migrate-'))
    const tempPath = path.join(directory, 'take.webm')
    await fs.writeFile(tempPath, `take ${sequence}`)
    const folder = `commons/${sara._id}_${sequence}/greetings_daily/good_morning`
    const { key } = await archive.save({ tempPath, ext: '.webm', folder, fileName: 'good_morning.webm', mimeType: 'video/webm' })
    await fs.rm(directory, { recursive: true, force: true })
    const [doc] = await mongoose.models.Submission.create([{
      user: sara._id, video: video.id, trimStart: 0, trimEnd: 2, duration: 3, source: 'camera',
      recording: { driver: 'gdrive-archive', key, mimeType: 'video/webm', size: 6, archivePath: `${folder}/good_morning.webm` },
      createdAt,
    }])
    return { id: doc._id, key }
  }

  test('D3: a dry run changes nothing; --apply moves files (same Drive ids), sets archivePath and take numbers, removes empty old folders; a second run does nothing', async () => {
    const { migrateDriveLayout } = await import('../../scripts/migrateDriveLayout.js')
    const { storageService } = await import('../../src/services/storage/index.js')
    const models = mongoose.models
    const takes = [await oldTake(hello, 0, new Date('2026-11-01T10:00:00Z')), await oldTake(hello, 1, new Date('2026-11-03T10:00:00Z'))]
    const before = await models.Submission.find().sort({ createdAt: 1 }).lean()

    const dry = sink()
    const planned = await migrateDriveLayout({ models, storage: storageService, out: dry.stream, log: { error() {} } })
    assert.deepEqual(planned, { moved: 2, unchanged: 0, skipped: 0, failed: 0, foldersRemoved: 0 })
    assert.deepEqual(await models.Submission.find().sort({ createdAt: 1 }).lean(), before, 'the dry run wrote nothing')
    assert.equal(archive.calls.move, 0)
    const contributorFolder = `Sara Ahmed (${id6(sara._id)})`
    const target = `commons/${contributorFolder}/Greetings Daily/Good Morning`
    assert.match(dry.text(), /^submissionId,action,oldPath,newPath,takeNumber,driveFileId,note\r\n/)
    assert.ok(dry.text().includes(`would move,commons/${sara._id}_0/greetings_daily/good_morning/good_morning.webm,${target}/good_morning__take-01__2026-11-01.webm,1`))

    const applied = sink()
    const counts = await migrateDriveLayout({ models, storage: storageService, apply: true, out: applied.stream, log: { error() {} } })
    assert.deepEqual(counts, { moved: 2, unchanged: 0, skipped: 0, failed: 0, foldersRemoved: 2 })
    const after = await models.Submission.find().sort({ createdAt: 1 }).lean()
    assert.deepEqual(after.map((item) => item.recording.key), takes.map((take) => take.key), 'Drive file ids are unchanged')
    assert.deepEqual(after.map((item) => item.takeNumber), [1, 2])
    assert.deepEqual(after.map((item) => item.recording.archivePath), [
      `${target}/good_morning__take-01__2026-11-01.webm`,
      `${target}/good_morning__take-02__2026-11-03.webm`,
    ])
    for (const item of after) assert.equal(pathOf(archive.files.get(item.recording.key)), item.recording.archivePath)
    assert.deepEqual(await archive.listFolders('commons'), [contributorFolder], 'the empty <userId>_<n> folders are gone')
    const user = await models.User.findById(sara._id).lean()
    assert.equal(user.archiveFolder.name, contributorFolder)

    const again = await migrateDriveLayout({ models, storage: storageService, apply: true, out: sink().stream, log: { error() {} } })
    assert.deepEqual(again, { moved: 0, unchanged: 2, skipped: 0, failed: 0, foldersRemoved: 0 }, 'idempotent')
  })

  test('D3: a take that already has a number keeps it; only takes without one are numbered, after the highest so far', async () => {
    const { planMigration } = await import('../../scripts/migrateDriveLayout.js')
    const models = mongoose.models
    await oldTake(hello, 0, new Date('2026-11-01T10:00:00Z'))
    // A Phase 16 take numbered 3 (take 2 was deleted), and an old unnumbered take of another sign.
    await models.Submission.create([{
      user: sara._id, video: hello.id, trimStart: 0, trimEnd: 2, duration: 3, source: 'camera', takeNumber: 3, createdAt: new Date('2026-12-10T10:00:00Z'),
      recording: { driver: 'gdrive-archive', key: 'new-3', mimeType: 'video/webm', size: 6, archivePath: 'x/good_morning__take-03__2026-12-10.webm' },
    }])
    const plan = await planMigration(models)
    assert.deepEqual(plan.map((row) => row.takeNumber), [1, 3], 'the numbered take keeps 3; it is not renumbered to 2')
    assert.match(plan[1].newPath, /good_morning__take-03__2026-12-10\.webm$/)
  })

  test('T3: the migration names files by the day in Pakistan, as new takes are: 20:30 UTC on the 30th is the 1st', async () => {
    const { planMigration } = await import('../../scripts/migrateDriveLayout.js')
    await oldTake(hello, 0, new Date('2026-11-30T20:30:00Z'))
    const [row] = await planMigration(mongoose.models, { timeZone: 'Asia/Karachi' })
    assert.match(row.newPath, /good_morning__take-01__2026-12-01\.webm$/)
    const [utc] = await planMigration(mongoose.models, { timeZone: 'UTC' })
    assert.match(utc.newPath, /good_morning__take-01__2026-11-30\.webm$/)
  })

  test('M1: --limit 1 moves only the first file; the rest is reported "would move", and a later run moves it', async () => {
    const { migrateDriveLayout } = await import('../../scripts/migrateDriveLayout.js')
    const { storageService } = await import('../../src/services/storage/index.js')
    const models = mongoose.models
    await oldTake(hello, 0, new Date('2026-11-01T10:00:00Z'))
    await oldTake(hello, 1, new Date('2026-11-03T10:00:00Z'))

    const first = sink()
    const counts = await migrateDriveLayout({ models, storage: storageService, apply: true, limit: 1, out: first.stream, log: { error() {} } })
    assert.equal(counts.moved, 1)
    assert.equal(counts.left, 1)
    assert.equal(archive.calls.move, 1, 'one file moved')
    const rows = first.text().trim().split('\r\n').slice(1)
    assert.match(rows[0], /,move,/)
    assert.match(rows[1], /,would move,.*left for a later run \(--limit\)/)
    const after = await models.Submission.find().sort({ createdAt: 1 }).lean()
    assert.deepEqual(after.map((item) => item.takeNumber), [1, undefined], 'only the first is updated')

    const rest = await migrateDriveLayout({ models, storage: storageService, apply: true, out: sink().stream, log: { error() {} } })
    assert.equal(rest.moved, 1)
    assert.equal(rest.unchanged, 1)
    assert.equal('left' in rest, false)
    assert.deepEqual((await models.Submission.find().sort({ createdAt: 1 }).lean()).map((item) => item.takeNumber), [1, 2])
  })

  test('D3: a move that fails is reported and left as it was, and a folder that still holds a file is kept', async () => {
    const { migrateDriveLayout } = await import('../../scripts/migrateDriveLayout.js')
    const { storageService } = await import('../../src/services/storage/index.js')
    const take = await oldTake(hello, 0, new Date('2026-11-01T10:00:00Z'))
    archive.failOn.move = true
    const out = sink()
    const counts = await migrateDriveLayout({ models: mongoose.models, storage: storageService, apply: true, out: out.stream, log: { error() {} } })
    assert.equal(counts.failed, 1)
    assert.equal(counts.foldersRemoved, 0)
    assert.match(out.text(), /,failed,/)
    const stored = await mongoose.models.Submission.findById(take.id).lean()
    assert.match(stored.recording.archivePath, /_0\/greetings_daily/, 'unchanged')
    assert.deepEqual(await archive.listFolders('commons'), [`${sara._id}_0`])
  })
})

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { google } from 'googleapis'
import { temporaryDirectory } from '../support/videoServiceTestHelpers.js'
import { createGoogleDriveDriver } from '../../src/services/storage/googleDriveDriver.js'
import { parseServiceAccountCredentials } from '../../src/utils/parseCredentials.js'

/**
 * The real Google Drive driver against an in-process stand-in for the Drive v3 API
 * (`google.drive` is replaced for each test), so no network and no credentials are needed.
 */

const FOLDER_MIME = 'application/vnd.google-apps.folder'
const nextTick = () => new Promise((resolve) => setImmediate(resolve))

function fakeDriveApi() {
  const folders = new Map() // `${parentId}/${name}` -> folder id
  const calls = { list: 0, createFolder: 0, upload: 0 }
  const failures = { list: 0 }
  return {
    calls,
    failures,
    folders,
    files: {
      async list({ q }) {
        calls.list += 1
        await nextTick() // a real lookup takes time; concurrent uploads interleave here
        if (failures.list > 0) {
          failures.list -= 1
          throw new Error('Drive list failed')
        }
        const [, parentId, name] = /^'(.+?)' in parents and name = '(.+?)' and /.exec(q)
        const id = folders.get(`${parentId}/${name}`)
        return { data: { files: id ? [{ id }] : [] } }
      },
      async create({ requestBody, media }) {
        await nextTick()
        if (requestBody.mimeType === FOLDER_MIME) {
          calls.createFolder += 1
          const id = `folder-${calls.createFolder}`
          folders.set(`${requestBody.parents[0]}/${requestBody.name}`, id)
          return { data: { id } }
        }
        calls.upload += 1
        media?.body?.destroy?.()
        return { data: { id: `file-${calls.upload}` } }
      },
      async get() { return { data: { id: 'root', trashed: false } } },
      async delete() {},
    },
  }
}

function driverWithFakeApi(t) {
  const api = fakeDriveApi()
  t.mock.method(google, 'drive', () => api)
  const driver = createGoogleDriveDriver({
    oauth: { clientId: 'id', clientSecret: 'secret', refreshToken: 'token' },
    rootFolderId: 'root',
  })
  return { api, driver }
}

async function tempFile(t) {
  const directory = await temporaryDirectory(t)
  const file = path.join(directory, 'take.webm')
  await fs.writeFile(file, 'bytes')
  return file
}

test('B8: concurrent uploads to the same folder path create each Drive folder exactly once', async (t) => {
  const { api, driver } = driverWithFakeApi(t)
  const folder = 'commons/user-1_0/daily/hello'

  const saves = await Promise.all([1, 2, 3].map(async () => driver.save({
    tempPath: await tempFile(t), ext: '.webm', folder, fileName: 'hello.webm', mimeType: 'video/webm',
  })))

  assert.equal(saves.length, 3)
  assert.equal(api.calls.upload, 3, 'every file is uploaded')
  assert.equal(api.calls.createFolder, 4, 'one folder per path segment, not one per upload')
  assert.equal(api.calls.list, 4, 'each segment is looked up once and the result shared')
  assert.equal(api.folders.size, 4)
})

test('B8: sibling paths share their common parent folders', async (t) => {
  const { api, driver } = driverWithFakeApi(t)

  await Promise.all(['commons/a/daily', 'commons/b/daily'].map(async (folder) => driver.save({
    tempPath: await tempFile(t), ext: '.webm', folder, fileName: 'x.webm', mimeType: 'video/webm',
  })))

  // commons (shared) + a + a/daily + b + b/daily
  assert.equal(api.calls.createFolder, 5)
})

test('B8: a failed folder lookup is retried by the next upload, not cached', async (t) => {
  const { api, driver } = driverWithFakeApi(t)
  api.failures.list = 1

  await assert.rejects(() => tempFile(t).then((tempPath) => driver.save({ tempPath, folder: 'videos', fileName: 'a.mp4', mimeType: 'video/mp4' })), /Drive list failed/)
  const saved = await driver.save({ tempPath: await tempFile(t), folder: 'videos', fileName: 'b.mp4', mimeType: 'video/mp4' })

  assert.ok(saved.key)
  assert.equal(api.calls.createFolder, 1)
})

test('the Drive driver reads service-account JSON through utils/parseCredentials.js', (t) => {
  t.mock.method(google, 'drive', () => fakeDriveApi())
  let received
  t.mock.method(google.auth, 'GoogleAuth', function GoogleAuth(options) { received = options })

  const json = JSON.stringify({ client_email: 'svc@project.iam.gserviceaccount.com', private_key: '-----BEGIN KEY-----\\nabc\\n-----END KEY-----' })
  createGoogleDriveDriver({ serviceAccountJson: `'${json}'`, rootFolderId: 'root' })

  assert.equal(received.credentials.client_email, 'svc@project.iam.gserviceaccount.com')
  assert.equal(received.credentials.private_key, '-----BEGIN KEY-----\nabc\n-----END KEY-----')
  assert.deepEqual(received.scopes, ['https://www.googleapis.com/auth/drive'])
})

test('the Drive driver still names itself when no credentials are configured', () => {
  assert.throws(() => createGoogleDriveDriver({ rootFolderId: 'root', driverName: 'gdrive-archive' }), /^Error: \[gdrive-archive\] Missing Google credentials\.$/)
})

test('parseServiceAccountCredentials accepts quoted and double-encoded JSON and fixes key newlines', () => {
  const object = { client_email: 'svc@x', private_key: 'a\\nb' }
  const plain = JSON.stringify(object)
  // As stored in an env value: plain, wrapped in single quotes, double-encoded, or padded.
  for (const raw of [plain, `'${plain}'`, JSON.stringify(plain), `  ${plain}  `]) {
    const parsed = parseServiceAccountCredentials(raw)
    assert.equal(parsed.client_email, 'svc@x', raw)
    assert.equal(parsed.private_key, 'a\nb', raw)
  }
  assert.throws(() => parseServiceAccountCredentials('{not json'), /Failed to parse Service Account JSON/)
  assert.throws(() => parseServiceAccountCredentials(''), /missing/)
})

test('D3: move() re-parents and renames a file with one files.update, keeping its Drive id', async (t) => {
  const { api, driver } = driverWithFakeApi(t)
  const updates = []
  api.files.get = async ({ fileId, fields }) => (fields === 'parents, name' ? { data: { parents: ['old-folder'], name: 'hello.webm' } } : { data: { id: fileId } })
  api.files.update = async (params) => { updates.push(params); return { data: { id: params.fileId } } }
  const result = await driver.move('file-9', { folder: 'commons/Sara Ahmed (a1b2c3)/Daily/Hello', fileName: 'hello__take-01__2026-12-15.webm' })
  assert.deepEqual(result, { key: 'file-9', moved: true })
  assert.equal(updates.length, 1)
  const [update] = updates
  assert.equal(update.fileId, 'file-9')
  assert.equal(update.removeParents, 'old-folder')
  assert.match(update.addParents, /^folder-\d+$/)
  assert.deepEqual(update.requestBody, { name: 'hello__take-01__2026-12-15.webm' })
  assert.equal(update.supportsAllDrives, true)
})

test('D3: move() does nothing for a file already in place with its name', async (t) => {
  const { api, driver } = driverWithFakeApi(t)
  const target = await driver.folderId('commons/x/y')
  let updated = false
  api.files.get = async () => ({ data: { parents: [target], name: 'a.webm' } })
  api.files.update = async () => { updated = true }
  assert.deepEqual(await driver.move('file-1', { folder: 'commons/x/y', fileName: 'a.webm' }), { key: 'file-1', moved: false })
  assert.equal(updated, false)
})

test('D2: renameFolder() is one files.update with the new name', async (t) => {
  const { api, driver } = driverWithFakeApi(t)
  const updates = []
  api.files.update = async (params) => { updates.push(params); return { data: { id: params.fileId } } }
  const id = await driver.folderId('commons/Sara Ahmed (a1b2c3)')
  await driver.renameFolder(id, 'Sara Malik (a1b2c3)')
  assert.deepEqual(updates.map(({ fileId, requestBody }) => ({ fileId, requestBody })), [{ fileId: id, requestBody: { name: 'Sara Malik (a1b2c3)' } }])
})

test('D3: removeFolderIfEmpty() deletes a folder of empty folders, and keeps one that holds a file', async (t) => {
  const { api, driver } = driverWithFakeApi(t)
  const deleted = []
  // root -> commons -> old (empty sub-folder) and keep (one file)
  const tree = {
    root: [{ id: 'commons', name: 'commons', mimeType: FOLDER_MIME }],
    commons: [{ id: 'old', name: 'u_0', mimeType: FOLDER_MIME }, { id: 'keep', name: 'u_1', mimeType: FOLDER_MIME }],
    old: [{ id: 'old-sub', name: 'daily', mimeType: FOLDER_MIME }],
    'old-sub': [],
    keep: [{ id: 'file-1', name: 'a.webm', mimeType: 'video/webm' }],
  }
  api.files.list = async ({ q }) => {
    const [, parentId, name] = /^'(.+?)' in parents(?: and name = '(.+?)')?/.exec(q)
    const children = tree[parentId] ?? []
    return { data: { files: name ? children.filter((child) => child.name === name && child.mimeType === FOLDER_MIME) : children } }
  }
  api.files.delete = async ({ fileId }) => { deleted.push(fileId) }
  assert.equal(await driver.removeFolderIfEmpty('commons/u_0'), true)
  assert.deepEqual(deleted, ['old-sub', 'old'])
  assert.equal(await driver.removeFolderIfEmpty('commons/u_1'), false)
  assert.deepEqual(deleted, ['old-sub', 'old'], 'a folder with a file stays')
  assert.equal(await driver.removeFolderIfEmpty('commons/missing'), false)
  assert.deepEqual(await driver.listFolders('commons'), ['u_0', 'u_1'])
})

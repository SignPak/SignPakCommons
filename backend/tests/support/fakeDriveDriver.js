import fs from 'node:fs/promises'
import { Readable } from 'node:stream'
import { randomUUID } from 'node:crypto'

/**
 * In-memory stand-in for src/services/storage/googleDriveDriver.js, for tests that need
 * Drive-like behaviour without Google: opaque file-id keys (so a test cannot assume a path),
 * folders created on demand, and the same save/stat/createReadStream/remove surface.
 *
 * Unlike the local driver, save() does NOT consume tempPath — exactly like the real Drive
 * driver, which is what makes the C5 temp-file leak visible in a test.
 *
 * Failure injection:
 *   driver.failOn.save = new Error('quota')   // next save rejects
 *   driver.failOn.remove = true               // next remove rejects with a default error
 * Each switch clears itself after it fires once, unless you set `{ sticky: true }`.
 */
export function createFakeDriveDriver({ name = 'gdrive', rootFolderId = 'fake-root' } = {}) {
  /** key -> { key, folder, fileName, mimeType, ext, size, body } */
  const files = new Map()
  /** folder path -> folder id, mirroring the real driver's folder cache */
  const folders = new Map()
  const calls = { init: 0, save: 0, stat: 0, read: 0, remove: 0, move: 0, rename: 0 }

  const failOn = { save: null, stat: null, remove: null, move: null, rename: null }

  const maybeFail = (operation) => {
    const trigger = failOn[operation]
    if (!trigger) return
    if (!trigger.sticky) failOn[operation] = null
    const error = trigger instanceof Error ? trigger : trigger.error instanceof Error ? trigger.error : null
    throw error ?? new Error(`Fake Drive driver was told to fail on ${operation}`)
  }

  // Phase 16: the folder tree itself (id -> { name, parentId }), so folders can be renamed,
  // looked up by name like Drive does, and removed. `folders` stays the path -> id view.
  const tree = new Map()
  let folderCount = 0
  const childFolder = (parentId, name) => [...tree].find(([, node]) => node.parentId === parentId && node.name === name)?.[0]
  const pathOf = (id) => {
    const names = []
    for (let current = id; current && current !== rootFolderId; current = tree.get(current)?.parentId) names.unshift(tree.get(current)?.name)
    return `/${names.join('/')}`
  }
  const refreshPaths = () => {
    folders.clear()
    for (const id of tree.keys()) folders.set(pathOf(id), id)
  }

  const folderIdFor = (folder) => {
    if (!folder) return rootFolderId
    let parent = rootFolderId
    for (const segment of String(folder).split('/').filter(Boolean)) {
      let id = childFolder(parent, segment)
      if (!id) {
        folderCount += 1
        id = `folder-${folderCount}`
        tree.set(id, { name: segment, parentId: parent })
        folders.set(pathOf(id), id)
      }
      parent = id
    }
    return parent
  }
  const findFolder = (folder) => {
    let parent = rootFolderId
    for (const segment of String(folder).split('/').filter(Boolean)) {
      parent = childFolder(parent, segment)
      if (!parent) return null
    }
    return parent
  }
  const removeIfEmpty = (id) => {
    let empty = ![...files.values()].some((file) => file.parentId === id)
    for (const [childId, node] of [...tree]) if (node.parentId === id && !removeIfEmpty(childId)) empty = false
    if (empty) tree.delete(id)
    return empty
  }

  return {
    name,
    // The real Drive driver has no temp directory of its own (it reports null); uploads land
    // in the local driver's tempDir first, and storageService hands over the path.
    tempDir: null,

    get files() { return files },
    get folders() { return folders },
    get calls() { return calls },
    failOn,

    get tree() { return tree },

    reset() {
      files.clear()
      folders.clear()
      tree.clear()
      folderCount = 0
      failOn.save = null
      failOn.stat = null
      failOn.remove = null
      failOn.move = null
      failOn.rename = null
      for (const key of Object.keys(calls)) calls[key] = 0
    },

    async init() {
      calls.init += 1
    },

    async save({ tempPath, ext = '', folder, fileName, mimeType }) {
      calls.save += 1
      maybeFail('save')
      const body = await fs.readFile(tempPath)
      const key = `fake-drive-${randomUUID()}`
      files.set(key, {
        key,
        parentId: folderIdFor(folder),
        folder,
        fileName: fileName || `${key}${ext}`,
        mimeType,
        ext,
        size: body.byteLength,
        body,
      })
      return { key }
    },

    async stat(key) {
      calls.stat += 1
      maybeFail('stat')
      const file = files.get(key)
      if (!file) {
        const error = new Error(`Fake Drive file not found: ${key}`)
        error.code = 404
        throw error
      }
      return { size: file.size }
    },

    async createReadStream(key, range) {
      calls.read += 1
      const file = files.get(key)
      if (!file) {
        const error = new Error(`Fake Drive file not found: ${key}`)
        error.code = 404
        throw error
      }
      const body = range ? file.body.subarray(range.start, range.end + 1) : file.body
      return Readable.from(body)
    },

    // Phase 16 (D2/D3): the same folder operations as the real driver.
    async folderId(folder) { return folderIdFor(folder) },
    async renameFolder(id, name) {
      calls.rename += 1
      maybeFail('rename')
      const node = tree.get(id)
      if (!node) { const error = new Error(`Fake Drive folder not found: ${id}`); error.code = 404; throw error }
      node.name = name
      refreshPaths()
      for (const file of files.values()) if (file.parentId && tree.has(file.parentId)) file.folder = pathOf(file.parentId).slice(1)
    },
    async move(key, { folder, fileName }) {
      calls.move += 1
      maybeFail('move')
      const file = files.get(key)
      if (!file) { const error = new Error(`Fake Drive file not found: ${key}`); error.code = 404; throw error }
      const parentId = folderIdFor(folder)
      if (file.parentId === parentId && file.fileName === fileName) return { key, moved: false }
      Object.assign(file, { parentId, folder, fileName })
      return { key, moved: true }
    },
    async removeFolderIfEmpty(folder) {
      const id = findFolder(folder)
      if (!id) return false
      const removed = removeIfEmpty(id)
      refreshPaths()
      return removed
    },
    async listFolders(folder) {
      const id = findFolder(folder)
      return id ? [...tree].filter(([, node]) => node.parentId === id).map(([, node]) => node.name) : []
    },

    async remove(key) {
      calls.remove += 1
      maybeFail('remove')
      files.delete(key) // idempotent, like the real driver swallowing a 404
    },
  }
}

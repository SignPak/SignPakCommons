import { createReadStream } from 'node:fs'
import { google } from 'googleapis'
import { randomUUID } from 'node:crypto'
import { logger } from '../../utils/logger.js'
import { parseServiceAccountCredentials } from '../../utils/parseCredentials.js'

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive'
const FOLDER_MIME = 'application/vnd.google-apps.folder'

const escapeQueryValue = (value) => String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")

export function createGoogleDriveDriver({ serviceAccountJson, oauth, rootFolderId, driverName = 'gdrive' }) {
  if (!rootFolderId) throw new Error(`[${driverName}] Missing rootFolderId.`)

  let auth
  if (oauth?.clientId && oauth?.clientSecret && oauth?.refreshToken) {
    auth = new google.auth.OAuth2(oauth.clientId, oauth.clientSecret)
    auth.setCredentials({ refresh_token: oauth.refreshToken })
  } else {
    if (!serviceAccountJson) throw new Error(`[${driverName}] Missing Google credentials.`)
    const credentials = parseServiceAccountCredentials(serviceAccountJson)
    auth = new google.auth.GoogleAuth({ credentials, scopes: [DRIVE_SCOPE] })
  }
  const drive = google.drive({ version: 'v3', auth })
  // B8: path -> Promise<folder id>. The promise is stored before the lookup finishes, so two
  // uploads to the same new folder at the same moment share one list-or-create instead of
  // each creating their own copy. A failed lookup is evicted so the next upload retries it.
  const folderIds = new Map()

  async function findOrCreateFolder(parentId, name) {
    const listed = await drive.files.list({
      q: `'${escapeQueryValue(parentId)}' in parents and name = '${escapeQueryValue(name)}' and mimeType = '${FOLDER_MIME}' and trashed = false`,
      fields: 'files(id)',
      pageSize: 1,
      spaces: 'drive',
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    })
    const existing = listed.data.files?.[0]?.id
    if (existing) return existing
    const created = await drive.files.create({
      requestBody: { name, mimeType: FOLDER_MIME, parents: [parentId] },
      fields: 'id',
      supportsAllDrives: true,
    })
    return created.data.id
  }

  const cacheKeyOf = (folderPath) => `/${String(folderPath).split('/').filter(Boolean).join('/')}`

  /** Phase 16 (D3): a folder's id without creating it (null when any part is missing). */
  async function findFolder(folderPath) {
    let parentId = rootFolderId
    for (const name of String(folderPath).split('/').filter(Boolean)) {
      const listed = await drive.files.list({
        q: `'${escapeQueryValue(parentId)}' in parents and name = '${escapeQueryValue(name)}' and mimeType = '${FOLDER_MIME}' and trashed = false`,
        fields: 'files(id)', pageSize: 1, spaces: 'drive', supportsAllDrives: true, includeItemsFromAllDrives: true,
      })
      parentId = listed.data.files?.[0]?.id
      if (!parentId) return null
    }
    return parentId
  }

  /** Every non-trashed child of a folder: { id, name, mimeType }. */
  async function childrenOf(folderId) {
    const children = []
    let pageToken
    do {
      const listed = await drive.files.list({
        q: `'${escapeQueryValue(folderId)}' in parents and trashed = false`,
        fields: 'nextPageToken, files(id, name, mimeType)', pageSize: 100, pageToken, spaces: 'drive', supportsAllDrives: true, includeItemsFromAllDrives: true,
      })
      children.push(...(listed.data.files ?? []))
      pageToken = listed.data.nextPageToken
    } while (pageToken)
    return children
  }

  /** Deletes a folder holding nothing but empty folders. Returns whether it was deleted. */
  async function removeIfEmpty(folderId) {
    let empty = true
    for (const child of await childrenOf(folderId)) {
      if (child.mimeType !== FOLDER_MIME || !await removeIfEmpty(child.id)) empty = false
    }
    if (empty) await drive.files.delete({ fileId: folderId, supportsAllDrives: true })
    return empty
  }

  async function folderIdFor(folderPath) {
    if (!folderPath) return rootFolderId

    let parentId = rootFolderId
    let cacheKey = ''
    for (const name of String(folderPath).split('/').filter(Boolean)) {
      cacheKey = `${cacheKey}/${name}`
      let pending = folderIds.get(cacheKey)
      if (!pending) {
        const key = cacheKey
        pending = findOrCreateFolder(parentId, name)
        folderIds.set(key, pending)
        pending.catch(() => { if (folderIds.get(key) === pending) folderIds.delete(key) })
      }
      parentId = await pending
    }
    return parentId
  }

  async function uploadWithResumableSession({ tempPath, parentId, fileName, mimeType, ext }) {
    const safeMime = mimeType || 'video/mp4'
    const suffix = ext ? (ext.startsWith('.') ? ext : `.${ext}`) : ''
    const uploadName = fileName || `${randomUUID()}${suffix}`

    let res
    try {
      res = await drive.files.create({
        requestBody: { name: uploadName, parents: [parentId], mimeType: safeMime },
        media: { mimeType: safeMime, body: createReadStream(tempPath) },
        fields: 'id',
        supportsAllDrives: true,
      })
    } catch (err) {
      const responseText =
        typeof err?.response?.data === 'string'
          ? err.response.data
          : JSON.stringify(err?.response?.data ?? err?.errors ?? err?.message ?? {})
      logger.error(
        {
          err,
          googleStatus: err?.code ?? err?.response?.status,
          googleBody: err?.response?.data ?? err?.errors,
          responseText,
        },
        'Google Drive upload session creation failed'
      )
      throw new Error(
        `Google Drive upload session creation failed (${err?.code ?? err?.response?.status ?? 'unknown'}): ${responseText}`,
        { cause: err },
      )
    }

    const key = res.data.id
    if (!key) {
      const responseText = 'Google Drive upload succeeded but no file id was returned.'
      logger.error({ responseText }, 'Google Drive single-request upload failed')
      throw new Error(`Google Drive single-request upload failed: ${responseText}`)
    }
    return { key }
  }

  return {
    name: driverName,
    tempDir: null,

    async init() {
      await drive.files.get({ fileId: rootFolderId, fields: 'id, trashed', supportsAllDrives: true })
    },

    async save({ tempPath, ext = '', folder, fileName, mimeType }) {
      const parentId = await folderIdFor(folder)
      return uploadWithResumableSession({ tempPath, parentId, fileName, mimeType, ext })
    },

    async stat(key) {
      const response = await drive.files.get({ fileId: key, fields: 'size', supportsAllDrives: true })
      return { size: Number(response.data.size || 0) }
    },

    async createReadStream(key, range) {
      const headers = range ? { Range: `bytes=${range.start}-${range.end}` } : undefined
      const response = await drive.files.get({ fileId: key, alt: 'media', supportsAllDrives: true }, { responseType: 'stream', headers })
      return response.data
    },

    /**
     * Phase 16 (D2): the id of a folder path, created if needed. The contributor folder's id is
     * kept on the user, so renaming that one folder (renameFolder) follows a name change.
     */
    folderId: (folderPath) => folderIdFor(folderPath),

    /** Phase 16 (D2): one files.update. The path cache is cleared, so the next lookup asks Drive. */
    async renameFolder(id, name) {
      await drive.files.update({ fileId: id, requestBody: { name }, fields: 'id', supportsAllDrives: true })
      for (const [cacheKey, pending] of folderIds) {
        if (await pending.catch(() => null) === id) folderIds.delete(cacheKey)
      }
    },

    /**
     * Phase 16 (D3): moves a file to another folder and renames it in one files.update
     * (addParents/removeParents), so its Drive file id, and every pointer to it, stays the same.
     */
    async move(key, { folder, fileName }) {
      const parentId = await folderIdFor(folder)
      const { data } = await drive.files.get({ fileId: key, fields: 'parents, name', supportsAllDrives: true })
      const oldParents = (data.parents ?? []).filter((id) => id !== parentId)
      if (!oldParents.length && data.name === fileName) return { key, moved: false }
      await drive.files.update({
        fileId: key,
        addParents: oldParents.length ? parentId : undefined,
        removeParents: oldParents.length ? oldParents.join(',') : undefined,
        requestBody: { name: fileName },
        fields: 'id',
        supportsAllDrives: true,
      })
      return { key, moved: true }
    },

    /** Phase 16 (D3): deletes the folder at this path if it holds only empty folders. */
    async removeFolderIfEmpty(folderPath) {
      const id = await findFolder(folderPath)
      if (!id) return false
      const removed = await removeIfEmpty(id)
      if (removed) {
        const prefix = cacheKeyOf(folderPath)
        for (const cacheKey of [...folderIds.keys()]) if (cacheKey === prefix || cacheKey.startsWith(`${prefix}/`)) folderIds.delete(cacheKey)
      }
      return removed
    },

    /** Phase 16 (D3): the names of the folders directly in a folder path ([] when it is missing). */
    async listFolders(folderPath) {
      const id = await findFolder(folderPath)
      if (!id) return []
      return (await childrenOf(id)).filter((child) => child.mimeType === FOLDER_MIME).map((child) => child.name)
    },

    async remove(key) {
      try {
        await drive.files.delete({ fileId: key, supportsAllDrives: true })
      } catch (error) {
        if (error.code !== 404) throw error
      }
    },
  }
}

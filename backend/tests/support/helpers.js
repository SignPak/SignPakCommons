import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'

const require = createRequire(import.meta.url)

// Must run before anything imports src/config/env.js.
export const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'signpak-test-'))
Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGODB_URI: process.env.MONGODB_URI_TEST || 'mongodb://placeholder/unused',
  JWT_SECRET: 'test-secret-test-secret-test-secret-123456',
  EMAIL_HASH_SECRET: 'test-email-hash-secret-test-email-hash-secret',
  ADMIN_EMAIL: 'admin@signpak.test',
  ADMIN_PASSWORD: 'Admin@12345',
  BCRYPT_ROUNDS: '4',
  RATE_LIMIT_ENABLED: 'false',
  CLIENT_ORIGIN: 'http://localhost:5173',
  UPLOAD_DIR: uploadDir,
  MAX_VIDEO_UPLOAD_MB: '5',
  MAX_RECORDING_UPLOAD_MB: '5',
  // Phase 14: uploaded video files. The npm-installed ffmpeg and ffprobe (dev dependencies) stand
  // in for the Debian ones in the Docker image.
  MAX_FILE_UPLOAD_MB: '5',
  FFMPEG_PATH: require('ffmpeg-static'),
  FFPROBE_PATH: require('@ffprobe-installer/ffprobe').path,
  // Short enough that the "cooldown elapses" test does not have to wait 30 real seconds.
  SUBMISSION_COOLDOWN_MS: '200',
  // Phase 12: the team inbox for contact messages (the capture driver records it as the recipient).
  CONTACT_INBOX_EMAIL: 'contact-team@signpak.test, contact-second@signpak.test',
})

export const webm = (size = 2000) => Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(size, 7)])
export const mp4 = (size = 2000) => Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.alloc(size, 9)])
export const jpeg = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 1)])

/** Tiny fetch wrapper with a cookie jar, so each Client behaves like one browser. */
export class Client {
  constructor(baseUrl) { this.baseUrl = baseUrl; this.cookies = new Map() }

  async request(method, url, { json, form, headers = {}, raw = false } = {}) {
    const init = { method, headers: { ...headers } }
    if (this.cookies.size) init.headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ')
    if (json !== undefined) { init.headers['content-type'] = 'application/json'; init.body = JSON.stringify(json) }
    if (form) init.body = form
    const res = await fetch(this.baseUrl + url, init)
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(';')
      const [name, value] = pair.split('=')
      const expired = attrs.some((a) => /^\s*(max-age=0|expires=thu, 01 jan 1970)/i.test(a))
      if (expired || !value) this.cookies.delete(name.trim()); else this.cookies.set(name.trim(), value)
    }
    const type = res.headers.get('content-type') || ''
    const body = raw ? Buffer.from(await res.arrayBuffer()) : type.includes('json') ? await res.json() : await res.text()
    return { status: res.status, body, headers: res.headers, setCookie: res.headers.getSetCookie() }
  }

  get = (url, options) => this.request('GET', url, options)
  post = (url, json, options) => this.request('POST', url, { json, ...options })
  patch = (url, json, options) => this.request('PATCH', url, { json, ...options })
  delete = (url, options) => this.request('DELETE', url, options)
  upload = (url, form, options) => this.request('POST', url, { form, ...options })
}

export const videoForm = (fields, { video = webm(), poster } = {}) => {
  const form = new FormData()
  for (const [key, value] of Object.entries(fields)) form.append(key, value)
  if (video) form.append('video', new Blob([video], { type: 'video/webm' }), 'video.webm')
  if (poster) form.append('poster', new Blob([poster], { type: 'image/jpeg' }), 'poster.jpg')
  return form
}

export const recordingForm = (fields, { file = webm(3000), type = 'video/webm' } = {}) => {
  const form = new FormData()
  for (const [key, value] of Object.entries(fields)) form.append(key, value)
  if (file) form.append('recording', new Blob([file], { type }), 'take.webm')
  return form
}

export const filesIn = (folder) => {
  const dir = path.join(uploadDir, folder)
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const relative = path.join(folder, entry.name)
    return entry.isDirectory() ? filesIn(relative) : [relative]
  })
}

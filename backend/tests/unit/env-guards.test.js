import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import test from 'node:test'

/**
 * env.js calls process.exit(1) on a bad configuration, so each case runs in its own child
 * process. The point is that the two test-only switches cannot be turned on in production:
 * the server refuses to boot instead of quietly exposing the hook or swallowing email.
 */

const PRODUCTION_ENV = {
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb://127.0.0.1/signpakcommons',
  JWT_SECRET: 'production-secret-production-secret-123456',
  ADMIN_EMAIL: 'admin@signpak.test',
  ADMIN_PASSWORD: 'Admin@12345',
  BREVO_API_KEY: 'brevo-key',
  BREVO_SENDER_EMAIL: 'auth@signpak.test',
  CONTACT_INBOX_EMAIL: 'team@signpak.test',
  EMAIL_HASH_SECRET: 'production-email-hash-secret-production-email-hash',
  TRUST_PROXY: 'true',
  COOKIE_SECURE: 'true',
}

/** Loads env.js in a child process; returns { status, stdout, stderr }. */
function loadEnv(overrides) {
  const script = 'const { env } = await import("./src/config/env.js"); console.log(JSON.stringify({ emailDriver: env.EMAIL_DRIVER, hooks: env.E2E_TEST_HOOKS }))'
  try {
    const stdout = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: process.cwd(),
      encoding: 'utf8',
      // A clean environment: the test runner's own NODE_ENV/EMAIL_DRIVER must not leak in.
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, ...overrides },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    return { status: 0, stdout, stderr: '' }
  } catch (error) {
    return { status: error.status ?? 1, stdout: error.stdout ?? '', stderr: error.stderr ?? '' }
  }
}

test('a valid production configuration starts with brevo mail and no test hooks', () => {
  const result = loadEnv(PRODUCTION_ENV)
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(JSON.parse(result.stdout.trim()), { emailDriver: 'brevo', hooks: false })
})

test('production refuses to start with E2E_TEST_HOOKS enabled', () => {
  const result = loadEnv({ ...PRODUCTION_ENV, E2E_TEST_HOOKS: 'true' })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /E2E_TEST_HOOKS/)
  assert.match(result.stderr, /never be enabled in production/)
})

test('production refuses to start with the capture email driver', () => {
  const result = loadEnv({ ...PRODUCTION_ENV, EMAIL_DRIVER: 'capture' })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /EMAIL_DRIVER/)
  assert.match(result.stderr, /never delivers mail/)
})

test('an unknown email driver is rejected in every environment', () => {
  const result = loadEnv({ ...PRODUCTION_ENV, NODE_ENV: 'development', EMAIL_DRIVER: 'smtp' })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /EMAIL_DRIVER/)
})

test('test environments may enable the hooks and the capture driver', () => {
  const result = loadEnv({
    NODE_ENV: 'test',
    MONGODB_URI: 'mongodb://placeholder/unused',
    JWT_SECRET: 'test-secret-test-secret-test-secret-123456',
    ADMIN_EMAIL: 'admin@signpak.test',
    ADMIN_PASSWORD: 'Admin@12345',
    E2E_TEST_HOOKS: 'true',
    EMAIL_DRIVER: 'capture',
  })
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(JSON.parse(result.stdout.trim()), { emailDriver: 'capture', hooks: true })
})

test('C3: production refuses to start without EMAIL_HASH_SECRET, or with a short one', () => {
  const { EMAIL_HASH_SECRET: _omitted, ...withoutSecret } = PRODUCTION_ENV
  const missing = loadEnv(withoutSecret)
  assert.equal(missing.status, 1)
  assert.match(missing.stderr, /EMAIL_HASH_SECRET/)
  assert.match(missing.stderr, /never change it/)
  assert.equal(loadEnv({ ...withoutSecret, EMAIL_HASH_SECRET: '' }).status, 1, 'an empty value counts as missing')
  assert.equal(loadEnv({ ...withoutSecret, EMAIL_HASH_SECRET: 'too-short' }).status, 1)
})

test('C3: outside production an empty EMAIL_HASH_SECRET falls back to the development key', () => {
  const { EMAIL_HASH_SECRET: _omitted, ...rest } = PRODUCTION_ENV
  const result = loadEnv({ ...rest, NODE_ENV: 'development', EMAIL_HASH_SECRET: '' })
  assert.equal(result.status, 0, result.stderr)
})

/** env.adminEmails from a child process: ADMIN_EMAIL plus the parsed ADMIN_EMAILS. */
function loadAdminEmails(overrides) {
  const script = 'const { env } = await import("./src/config/env.js"); console.log(JSON.stringify(env.adminEmails))'
  try {
    const stdout = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: process.cwd(),
      encoding: 'utf8',
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, ...PRODUCTION_ENV, ...overrides },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    return { status: 0, emails: JSON.parse(stdout.trim()), stderr: '' }
  } catch (error) {
    return { status: error.status ?? 1, emails: null, stderr: error.stderr ?? '' }
  }
}

test('S7: ADMIN_EMAILS is optional; ADMIN_EMAIL is always on the admin list', () => {
  const result = loadAdminEmails({})
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(result.emails, ['admin@signpak.test'])
})

test('S7: ADMIN_EMAILS is split on commas, trimmed, lowercased and de-duplicated', () => {
  const result = loadAdminEmails({ ADMIN_EMAILS: ' Nida@Example.com, omar@example.com,,ADMIN@signpak.test, nida@example.com ' })
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(result.emails, ['admin@signpak.test', 'nida@example.com', 'omar@example.com'])
})

test('S7: an entry in ADMIN_EMAILS that is not an email stops the server from starting', () => {
  const result = loadAdminEmails({ ADMIN_EMAILS: 'nida@example.com, not-an-email' })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /ADMIN_EMAILS/)
})

/** env.CONTACT_INBOX_EMAIL from a child process, or the error. */
function loadContactInbox(overrides, base = PRODUCTION_ENV) {
  const script = 'const { env } = await import("./src/config/env.js"); console.log(JSON.stringify({ inbox: env.CONTACT_INBOX_EMAIL, web3forms: env.WEB3FORMS_ACCESS_KEY ?? null }))'
  try {
    const stdout = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: process.cwd(),
      encoding: 'utf8',
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, ...base, ...overrides },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    return { status: 0, ...JSON.parse(stdout.trim()), stderr: '' }
  } catch (error) {
    return { status: error.status ?? 1, stderr: error.stderr ?? '' }
  }
}

const { CONTACT_INBOX_EMAIL: _inbox, ...PRODUCTION_WITHOUT_INBOX } = PRODUCTION_ENV

test('FR13.13: production refuses to start without CONTACT_INBOX_EMAIL, with a clear message', () => {
  for (const missing of [PRODUCTION_WITHOUT_INBOX, { ...PRODUCTION_WITHOUT_INBOX, CONTACT_INBOX_EMAIL: '' }, { ...PRODUCTION_WITHOUT_INBOX, CONTACT_INBOX_EMAIL: ' , ' }]) {
    const result = loadEnv(missing)
    assert.equal(result.status, 1)
    assert.match(result.stderr, /CONTACT_INBOX_EMAIL: Required in production/)
    assert.match(result.stderr, /contact-form messages/)
  }
})

test('FR13.13: CONTACT_INBOX_EMAIL is split on commas, trimmed, lowercased and de-duplicated', () => {
  const result = loadContactInbox({ CONTACT_INBOX_EMAIL: ' Team@SignPak.test, second@signpak.test,,TEAM@signpak.test ' })
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(result.inbox, ['team@signpak.test', 'second@signpak.test'])
})

test('FR13.13: an invalid address, or more than five, in CONTACT_INBOX_EMAIL stops the server from starting', () => {
  const invalid = loadContactInbox({ CONTACT_INBOX_EMAIL: 'team@signpak.test, not-an-email' })
  assert.equal(invalid.status, 1)
  assert.match(invalid.stderr, /CONTACT_INBOX_EMAIL/)
  assert.match(invalid.stderr, /valid email address/)

  const six = Array.from({ length: 6 }, (_, index) => `team${index}@signpak.test`).join(',')
  const tooMany = loadContactInbox({ CONTACT_INBOX_EMAIL: six })
  assert.equal(tooMany.status, 1)
  assert.match(tooMany.stderr, /CONTACT_INBOX_EMAIL/)
  assert.match(tooMany.stderr, /at most 5/)

  // Six entries that are five distinct addresses after de-duplication are fine.
  const five = loadContactInbox({ CONTACT_INBOX_EMAIL: `${six.split(',').slice(0, 5).join(',')},TEAM0@signpak.test` })
  assert.equal(five.status, 0, five.stderr)
  assert.equal(five.inbox.length, 5)
})

test('FR13.13: CONTACT_INBOX_EMAIL is optional outside production', () => {
  for (const NODE_ENV of ['development', 'test']) {
    const result = loadContactInbox({ NODE_ENV }, PRODUCTION_WITHOUT_INBOX)
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(result.inbox, [])
  }
})

test('FR13.13: the old contact-provider key is no longer required, and one left in the environment is ignored', () => {
  // PRODUCTION_ENV has no WEB3FORMS_ACCESS_KEY: the first test in this file shows it starts.
  assert.equal('WEB3FORMS_ACCESS_KEY' in PRODUCTION_ENV, false)
  const leftover = loadContactInbox({ WEB3FORMS_ACCESS_KEY: 'old-web3forms-key' })
  assert.equal(leftover.status, 0, leftover.stderr)
  assert.equal(leftover.web3forms, null, 'the old key is not read')
  assert.deepEqual(leftover.inbox, ['team@signpak.test'])
})

/** Phase 14: the file-upload settings as env.js resolves them (a child process per case). */
function loadUploadSettings(overrides) {
  const script = 'const { env } = await import("./src/config/env.js"); console.log(JSON.stringify({ maxFileMb: env.MAX_FILE_UPLOAD_MB, maxRecordingMb: env.MAX_RECORDING_UPLOAD_MB, concurrency: env.TRANSCODE_CONCURRENCY, ffmpeg: env.FFMPEG_PATH, ffprobe: env.FFPROBE_PATH }))'
  try {
    const stdout = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: process.cwd(),
      encoding: 'utf8',
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, ...PRODUCTION_ENV, ...overrides },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    return { status: 0, ...JSON.parse(stdout.trim()), stderr: '' }
  } catch (error) {
    return { status: error.status ?? 1, stderr: error.stderr ?? '' }
  }
}

test('FR13.7: MAX_FILE_UPLOAD_MB defaults to 300 and the camera limit stays at 100; a bad value stops the server', () => {
  const defaults = loadUploadSettings({})
  assert.equal(defaults.status, 0, defaults.stderr)
  assert.equal(defaults.maxFileMb, 300)
  assert.equal(defaults.maxRecordingMb, 100)
  assert.equal(loadUploadSettings({ MAX_FILE_UPLOAD_MB: '500' }).maxFileMb, 500)
  for (const bad of ['0', '-5', 'lots', '5000']) {
    const result = loadUploadSettings({ MAX_FILE_UPLOAD_MB: bad })
    assert.equal(result.status, 1, `MAX_FILE_UPLOAD_MB=${bad} should be refused`)
    assert.match(result.stderr, /MAX_FILE_UPLOAD_MB/)
  }
})

test('FR13.8: TRANSCODE_CONCURRENCY defaults to 1 and takes 1 to 4; ffmpeg and ffprobe come from PATH unless FFMPEG_PATH / FFPROBE_PATH say otherwise', () => {
  const defaults = loadUploadSettings({})
  assert.equal(defaults.concurrency, 1)
  assert.equal(defaults.ffmpeg, 'ffmpeg')
  assert.equal(defaults.ffprobe, 'ffprobe')
  const set = loadUploadSettings({ TRANSCODE_CONCURRENCY: '2', FFMPEG_PATH: '/opt/ffmpeg/bin/ffmpeg', FFPROBE_PATH: '/opt/ffmpeg/bin/ffprobe' })
  assert.deepEqual([set.concurrency, set.ffmpeg, set.ffprobe], [2, '/opt/ffmpeg/bin/ffmpeg', '/opt/ffmpeg/bin/ffprobe'])
  for (const bad of ['0', '5', '1.5', 'many']) {
    const result = loadUploadSettings({ TRANSCODE_CONCURRENCY: bad })
    assert.equal(result.status, 1, `TRANSCODE_CONCURRENCY=${bad} should be refused`)
    assert.match(result.stderr, /TRANSCODE_CONCURRENCY/)
  }
})

/** env.ARCHIVE_TIMEZONE from a child process, or the error (Phase 16.1). */
function loadArchiveTimezone(overrides) {
  const script = 'const { env } = await import("./src/config/env.js"); console.log(JSON.stringify(env.ARCHIVE_TIMEZONE))'
  try {
    const stdout = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: process.cwd(),
      encoding: 'utf8',
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, ...PRODUCTION_ENV, ...overrides },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    return { status: 0, zone: JSON.parse(stdout.trim()), stderr: '' }
  } catch (error) {
    return { status: error.status ?? 1, zone: null, stderr: error.stderr ?? '' }
  }
}

test('T2: ARCHIVE_TIMEZONE defaults to Asia/Karachi, takes any IANA zone or UTC, and refuses anything else', () => {
  assert.equal(loadArchiveTimezone({}).zone, 'Asia/Karachi')
  assert.equal(loadArchiveTimezone({ ARCHIVE_TIMEZONE: 'Europe/London' }).zone, 'Europe/London')
  assert.equal(loadArchiveTimezone({ ARCHIVE_TIMEZONE: 'UTC' }).zone, 'UTC')
  for (const bad of ['Pakistan', 'Asia/Lahore', '+05:00']) {
    const result = loadArchiveTimezone({ ARCHIVE_TIMEZONE: bad })
    assert.equal(result.status, 1, bad)
    assert.match(result.stderr, /ARCHIVE_TIMEZONE must be an IANA time zone/, bad)
  }
})

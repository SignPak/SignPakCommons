import assert from 'node:assert/strict'
import test from 'node:test'
import { replace } from '../support/videoServiceTestHelpers.js'
import { userRepo } from '../../src/repositories/userRepo.js'
import { authService } from '../../src/services/authService.js'
import { hashEmail } from '../../src/utils/emailHash.js'
import { logger } from '../../src/utils/logger.js'

/**
 * Phase 16.1 (item 5): ensureAdminFromEnv runs at every boot. When it creates or promotes the
 * env admin, the log line names the account by its email hash (as login attempts do), never by
 * the address itself.
 */

function captureInfo(t) {
  const lines = []
  t.mock.method(logger, 'info', (fields, message) => { lines.push({ fields, message }) })
  return lines
}

test('L1: creating the env admin logs its email hash, and no line holds an @', async (t) => {
  const lines = captureInfo(t)
  replace(t, userRepo, 'findByEmail', async () => null)
  replace(t, userRepo, 'create', async (fields) => ({ id: 'admin-1', ...fields }))
  replace(t, authService, 'syncAdmins', async () => {})
  await authService.ensureAdminFromEnv()
  const line = lines.find((entry) => entry.message === 'Admin account created from environment')
  assert.ok(line, 'the boot line is written')
  assert.deepEqual(line.fields, { emailHash: hashEmail(process.env.ADMIN_EMAIL) })
  for (const entry of lines) assert.doesNotMatch(JSON.stringify(entry), /@/, entry.message)
})

test('L1: promoting an existing account to admin logs no email address either', async (t) => {
  const lines = captureInfo(t)
  replace(t, userRepo, 'findByEmail', async () => ({ role: 'user', emailVerified: false }))
  replace(t, userRepo, 'save', async (user) => user)
  replace(t, authService, 'syncAdmins', async () => {})
  await authService.ensureAdminFromEnv()
  const line = lines.find((entry) => entry.message === 'Existing account promoted or verified as admin from environment')
  assert.ok(line)
  assert.equal(typeof line.fields.emailHash, 'string')
  for (const entry of lines) assert.doesNotMatch(JSON.stringify(entry), /@/, entry.message)
})

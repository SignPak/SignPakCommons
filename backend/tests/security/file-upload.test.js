import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'
import { filesIn, videoForm } from '../support/helpers.js'

/**
 * SECURITY, Phase 14: POST /api/v1/submissions/file (a contributor's uploaded video file).
 * Contributors only (the access matrix also lists it), consent required, the type decided from
 * the bytes (B6), and behind the upload rate limit. Rate limiting is off in the other suites,
 * so this file loads env.js with it on before the shared API context switches it off again.
 */

process.env.RATE_LIMIT_ENABLED = 'true'
await import('../../src/config/env.js')
const { useApiContext } = await import('../support/apiContext.js')

const FIXTURE = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'fixtures', 'media', 'landscape-small.webm'))
const UPLOAD_LIMIT = 60 // uploadLimiter: 60 uploads per 15 minutes

const getContext = useApiContext({ after })
let admin, contributor, createVerifiedUser, video

const fileForm = (fields, { file = FIXTURE, type = 'video/webm' } = {}) => {
  const form = new FormData()
  for (const [key, value] of Object.entries(fields)) form.append(key, value)
  if (file) form.append('video', new Blob([file], { type }), 'clip.webm')
  return form
}

before(async () => {
  ;({ admin, contributor, createVerifiedUser } = await getContext())
  const category = (await admin.post('/categories', { label: 'File security', tone: 'red' })).body.data
  video = (await admin.upload('/videos', videoForm({ title: 'Reference', categoryId: category.id, durationSec: '3' }))).body.data
})

describe('security: uploading a video file', () => {
  test('SE-1: an admin cannot submit a video file (contributors only)', async () => {
    const res = await admin.upload('/submissions/file', fileForm({ videoId: video.id, selfRecorded: 'true' }))
    assert.equal(res.status, 403, JSON.stringify(res.body))
    assert.deepEqual(filesIn('commons'), [])
    assert.deepEqual(filesIn('tmp'), [])
  })

  test('OR-19: a contributor who has not accepted the consent notice cannot upload a file', async () => {
    const withoutConsent = await createVerifiedUser({ firstName: 'Nida', surname: 'Raza', email: 'nida.file@example.com', consent: false })
    const res = await withoutConsent.upload('/submissions/file', fileForm({ videoId: video.id, selfRecorded: 'true' }))
    assert.equal(res.status, 403, JSON.stringify(res.body))
    assert.equal(res.body.error.code, 'CONSENT_REQUIRED')
    assert.deepEqual(filesIn('commons'), [])
    assert.deepEqual(filesIn('tmp'), [])
  })

  test('B6: disguised files (photo, sound, text) labelled video/mp4 are refused on the file route', async () => {
    const disguises = {
      'HEIC photo': Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(4), Buffer.from('mif1heic'), Buffer.alloc(2000, 3)]),
      'M4A sound': Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from('ftypM4A '), Buffer.alloc(4), Buffer.from('isom'), Buffer.alloc(2000, 3)]),
      'plain text': Buffer.from('this is not a video at all, just text pretending'),
    }
    for (const [name, bytes] of Object.entries(disguises)) {
      const res = await contributor.upload('/submissions/file', fileForm({ videoId: video.id, selfRecorded: 'true' }, { file: bytes, type: 'video/mp4' }))
      assert.equal(res.status, 422, `${name}: ${JSON.stringify(res.body)}`)
    }
    assert.deepEqual(filesIn('commons'), [])
    assert.deepEqual(filesIn('tmp'), [])
  })

  test('SE-10: the file route is rate limited: past the upload limit it answers 429', async () => {
    // Requests without a file are refused (422) after the limiter has counted them.
    let status = 0
    for (let sent = 0; sent < UPLOAD_LIMIT + 5 && status !== 429; sent += 1) {
      status = (await contributor.upload('/submissions/file', fileForm({ videoId: video.id, selfRecorded: 'true' }, { file: null }))).status
      assert.ok(status === 422 || status === 429, `unexpected ${status}`)
      if (status === 429) assert.ok(sent >= UPLOAD_LIMIT - 10, `limited too early, after ${sent}`)
    }
    assert.equal(status, 429)
  })
})

import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test } from '../support/test.js'
import { apiSession, publishedVideo, signUpThroughUi, uniqueEmail } from '../support/flows.js'

/**
 * Phase 16 (B6, the owner's change): the file is reviewed where it was chosen, not on the editor
 * page; the trim applies when the handle is let go and Submit & next replaces "Yes, submit".
 *
 * FR13.8 (Phase 14): a contributor uploads a video file instead of recording. In every browser:
 * choose a file, trim it, tick "I recorded it myself", submit, and it is accepted (the cooldown
 * starts) and stored as source "upload". A file over the 300 MB limit is refused in the browser,
 * with the limit named, before anything is uploaded.
 *
 * The clip is an H.264 MP4 with sound. A browser that cannot play it (the Windows WebKit build)
 * gets the editor's "can't preview, submit it whole" path instead of the trim, and the test says
 * so in an annotation. The Linux WebKit build that CI runs plays it.
 */

const CLIP = fileURLToPath(new URL('../fixtures/clip-with-sound.mp4', import.meta.url))
const MiB = 1024 * 1024

test('FR13.8: choose a video file, trim it, tick the declaration and submit; it is accepted and stored as an upload', async ({ page, request, playwright }, testInfo) => {
  test.setTimeout(120_000)
  const { video } = await publishedVideo(playwright, `file-${testInfo.project.name}-${Date.now()}`)
  await signUpThroughUi(page, request, { email: uniqueEmail(`file-${testInfo.project.name}`), firstName: 'Hina' })

  await page.goto(`/watch?v=${video.id}`)
  await expect(page.getByRole('button', { name: 'Upload a video file' })).toBeVisible()
  await page.getByLabel('Video file to upload').setInputFiles(CLIP)
  await expect(page.getByRole('button', { name: /Submit & next/ })).toBeVisible()
  await expect(page).toHaveURL(/\/watch\?v=/)

  const trimButton = page.getByRole('button', { name: 'Trim' })
  const fallback = page.getByText(/can't be previewed or trimmed here/)
  // The file is read in the page first: once it plays, Trim is offered; if it cannot, the fallback says so.
  await expect(trimButton.or(fallback)).toBeVisible()
  const trimmed = await trimButton.isVisible()
  if (trimmed) {
    await expect(page.getByLabel('Your video')).toHaveJSProperty('muted', true)
    await expect(page.getByText('Sound is removed when you upload.')).toBeVisible()
    await trimButton.click()
    await page.getByLabel('Trim start').fill('0.5')
  } else {
    testInfo.annotations.push({ type: 'note', description: `${testInfo.project.name} cannot play the MP4 here, so the untrimmed fallback was used.` })
  }

  // Submit waits for the declaration, and says why next to the button.
  const submit = page.getByRole('button', { name: /Submit & next/ })
  await expect(submit).toBeDisabled()
  await expect(page.locator('#take-submit-reason')).toHaveText(/Tick the box above/)
  await page.getByLabel('This video shows me signing, and I recorded it myself.').check()
  await expect(submit).toBeEnabled()
  await submit.click()
  await expect(page.getByText(/You've recorded every sign in/)).toBeVisible()
  await page.getByRole('button', { name: 'Upload now' }).click()

  // Accepted once the server has converted it.
  await expect(page.getByText('✓ Video submitted')).toBeVisible({ timeout: 60_000 })

  const admin = await apiSession(playwright)
  const listed = await admin.get('/api/v1/admin/submissions', { params: { videoId: video.id } })
  expect(listed.status(), await listed.text()).toBe(200)
  const [stored] = (await listed.json()).data.items
  await admin.dispose()
  expect(stored).toMatchObject({ source: 'upload', mimeType: 'video/mp4' })
  if (trimmed) expect(stored.trimStart).toBeCloseTo(0.5, 1)
  expect(stored.trimEnd).toBeGreaterThan(stored.trimStart)
})

test('FR13.7: a video file over 300 MB is refused in the browser with the limit, and nothing is uploaded', async ({ page, request, playwright }, testInfo) => {
  const { video } = await publishedVideo(playwright, `file-limit-${testInfo.project.name}-${Date.now()}`)
  await signUpThroughUi(page, request, { email: uniqueEmail(`file-limit-${testInfo.project.name}`), firstName: 'Iqra' })

  // A sparse file: 301 MB long, almost nothing on disk.
  const tooBig = testInfo.outputPath('too-big.mp4')
  const handle = fs.openSync(tooBig, 'w')
  fs.writeSync(handle, Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom')]))
  fs.ftruncateSync(handle, 301 * MiB)
  fs.closeSync(handle)

  let uploaded = false
  page.on('request', (sent) => { if (sent.url().includes('/submissions/file')) uploaded = true })
  await page.goto(`/watch?v=${video.id}`)
  await page.getByLabel('Video file to upload').setInputFiles(tooBig)
  await expect(page.getByText(/This file is 301 MB\. Video files can be at most 300 MB\./)).toBeVisible()
  await expect(page).toHaveURL(/\/watch\?v=/)
  expect(uploaded).toBe(false)
  fs.rmSync(tooBig, { force: true })
})

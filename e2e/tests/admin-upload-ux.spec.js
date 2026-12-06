import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '../support/test.js'
import { apiOrigin } from '../playwright.config.js'

/**
 * Phase 13: Admin → Videos, "Add a base video". In the live check an admin chose a file, kept
 * "Remove sound" ticked (the default), and found "Upload video" and the auto-poster checkbox
 * disabled until "Apply changes" was clicked, with one line of small text under the button as
 * the only hint. Now one click processes and uploads, the auto-poster checkbox can be ticked
 * right away, and every disabled control says why next to it.
 *
 * As in admin-video-tool.spec.js, Playwright's Windows WebKit build plays no video at all, so
 * there the one-click test checks the editor's fallback (an unchanged upload) and says so in an
 * annotation. The Linux WebKit build that CI runs plays video.
 */

const ADMIN = { email: process.env.ADMIN_EMAIL || 'admin@signpak.test', password: process.env.ADMIN_PASSWORD || 'Admin@12345' }
const fixture = (name) => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url))
const POSTER = fixture('poster.jpg')
const CLIPS = [
  { file: fixture('clip-with-sound.webm'), type: 'video/webm', video: 'V_VP8', audio: 'A_OPUS' },
  { file: fixture('clip-with-sound.mp4'), type: 'video/mp4', video: 'avc1', audio: 'mp4a' },
]
const tracks = (clip, buffer) => ({ video: buffer.includes(clip.video), audio: buffer.includes(clip.audio) })
const AUTO_FRAME = /auto-generated frame/i

/** The first clip this browser can actually decode, or null. */
async function playableClip(page) {
  for (const clip of CLIPS) {
    const bytes = [...fs.readFileSync(clip.file)]
    const plays = await page.evaluate(({ bytes, type }) => new Promise((resolve) => {
      const video = document.createElement('video')
      video.muted = true
      video.onloadedmetadata = () => resolve(true)
      video.onerror = () => resolve(false)
      setTimeout(() => resolve(false), 8000)
      video.src = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }))
    }), { bytes, type: clip.type })
    if (plays) return clip
  }
  return null
}

async function openAddVideoForm(page) {
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'Good to see you.' })).toBeVisible()
  await page.getByLabel('Email address').fill(ADMIN.email)
  await page.getByLabel('Password', { exact: true }).fill(ADMIN.password)
  await page.getByRole('button', { name: /log in/i }).click()
  await expect(page).not.toHaveURL(/\/login/)
  await page.goto('/admin/videos')
  const form = page.getByRole('form', { name: 'Add a base video' })
  await expect(form).toBeVisible()
  return form
}

/** The visible text of every element a control's aria-describedby points at. */
const reasonOf = (locator) => locator.evaluate((element) => (element.getAttribute('aria-describedby') || '')
  .split(/\s+/).filter(Boolean)
  .map((id) => document.getElementById(id)?.textContent || '')
  .join(' '))

async function newCategory(api, project) {
  const category = await api.post('/api/v1/categories', { data: { label: `One click ${project} ${Date.now()}`, tone: 'blue' } })
  expect(category.status()).toBe(201)
  return (await category.json()).data.label
}

test('FR13.11: one click on “Apply changes and upload” removes the sound, uploads the video and gives it an auto-generated poster', async ({ page, playwright }, testInfo) => {
  test.setTimeout(120_000) // the first load compiles a 32 MB WebAssembly module
  const api = await playwright.request.newContext({ baseURL: apiOrigin })
  expect((await api.post('/api/v1/auth/login', { data: ADMIN })).status()).toBe(200)
  const categoryLabel = await newCategory(api, testInfo.project.name)

  const form = await openAddVideoForm(page)
  const clip = await playableClip(page)
  const title = `One click ${testInfo.project.name} ${Date.now()}`
  const created = () => page.waitForResponse((response) => response.url().endsWith('/api/v1/videos') && response.request().method() === 'POST')

  if (!clip) {
    // No preview in this engine: the editor offers the original file, the button says "Upload
    // video", and a frame that cannot be taken is reported in the form with the file kept.
    testInfo.annotations.push({ type: 'limitation', description: `${testInfo.project.name} on ${process.platform} plays no video, so this checks the unchanged upload; one-click processing is checked in the other engines (and in WebKit on CI).` })
    await form.locator('label.upload-pick input[type="file"]').setInputFiles(CLIPS[0].file)
    await expect(form.getByText('This browser could not preview the file.')).toBeVisible()
    await form.getByLabel('Title').fill(title)
    await form.getByRole('checkbox', { name: AUTO_FRAME }).check()
    await form.getByRole('button', { name: 'Upload video' }).click()
    await expect(form.getByRole('alert')).toHaveText('A frame could not be generated. Choose a poster image instead.')
    await expect(form.getByText('clip-with-sound.webm')).toBeVisible()
    await form.getByLabel(/^Poster image/).setInputFiles(POSTER)
    const response = created()
    await form.getByRole('button', { name: 'Upload video' }).click()
    expect((await response).status()).toBe(201)
    await expect(form.getByText(`“${title}” added`, { exact: false })).toBeVisible()
    await api.dispose()
    return
  }

  await form.locator('label.upload-pick input[type="file"]').setInputFiles(clip.file)
  await expect(form.getByLabel('Remove sound')).toBeChecked()
  // The auto-poster checkbox can be ticked straight away, before any processing.
  const autoFrame = form.getByRole('checkbox', { name: AUTO_FRAME })
  await expect(autoFrame).toBeEnabled()
  await autoFrame.check()
  await form.getByLabel('Title').fill(title)
  await form.getByLabel('Category').selectOption({ label: categoryLabel })

  const response = created()
  await form.getByRole('button', { name: 'Apply changes and upload' }).click()
  // One progress display: processing, then uploading.
  await expect(form.getByRole('status').filter({ hasText: /Processing…|Uploading…/ })).toBeVisible()
  const done = await response
  expect(done.status(), await done.text()).toBe(201)
  await expect(form.getByText(`“${title}” added and live for contributors.`)).toBeVisible()

  // The stored file is ffmpeg's output (no sound), and the poster is the generated frame.
  const video = (await done.json()).data
  const file = await api.get(`/api/v1/videos/${video.id}/file`)
  expect(file.status()).toBe(200)
  expect(tracks(clip, await file.body())).toEqual({ video: true, audio: false })
  expect(video.poster).toMatch(/\/poster$/)
  const poster = await api.get(`/api/v1/videos/${video.id}/poster`)
  expect(poster.status()).toBe(200)
  expect(poster.headers()['content-type']).toMatch(/^image\/jpeg/)
  expect((await poster.body()).subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]))
  await api.dispose()
})

test('FR13.11: when the video cannot be processed, the form shows the error and keeps the chosen file', async ({ page }, testInfo) => {
  test.setTimeout(90_000)
  const form = await openAddVideoForm(page)
  const clip = await playableClip(page)
  test.skip(!clip, `${testInfo.project.name} on ${process.platform} plays no video, so the editor never processes here (checked in the other engines, and in WebKit on CI).`)

  // ffmpeg's core cannot be loaded (as on a lost connection).
  await page.route('**/ffmpeg/ffmpeg-core.*', (route) => route.abort())
  await form.locator('label.upload-pick input[type="file"]').setInputFiles(clip.file)
  await form.getByRole('checkbox', { name: AUTO_FRAME }).check()
  await form.getByRole('button', { name: 'Apply changes and upload' }).click()

  await expect(form.getByRole('alert')).toContainText('This browser could not process the video', { timeout: 60_000 })
  await expect(form.getByText(clip.file.split(/[\\/]/).pop())).toBeVisible()
  // Not stuck: the button is usable again.
  await expect(form.getByRole('button', { name: 'Apply changes and upload' })).toBeEnabled()
})

test('QA-20: each disabled control in “Add a base video” says why, next to it, through aria-describedby, with no serious axe problems', async ({ page }) => {
  const form = await openAddVideoForm(page)

  const upload = form.getByRole('button', { name: 'Upload video' })
  const autoFrame = form.getByRole('checkbox', { name: AUTO_FRAME })
  await expect(upload).toBeDisabled()
  expect(await reasonOf(upload)).toBe('Choose a video file first.')
  await expect(autoFrame).toBeDisabled()
  expect(await reasonOf(autoFrame)).toBe('Choose a video file first.')
  // Next to the control: the button's reason is the element right after it, and visible.
  await expect(upload.locator('xpath=following-sibling::*[1]')).toHaveText('Choose a video file first.')

  await form.locator('label.upload-pick input[type="file"]').setInputFiles(CLIPS[0].file)
  const primary = form.getByRole('button', { name: /^(Apply changes and upload|Upload video)$/ })
  await expect(autoFrame).toBeEnabled()
  await expect(primary).toBeDisabled()
  expect(await reasonOf(primary)).toBe('Choose a poster image, or tick “Use an auto-generated frame from this video as its poster”.')
  await autoFrame.check()
  const poster = form.getByLabel(/^Poster image/)
  await expect(poster).toBeDisabled()
  expect(await reasonOf(poster)).toBe('Untick “Use an auto-generated frame” to choose your own image.')
  await expect(primary).toBeEnabled()
  await autoFrame.uncheck()

  // axe, with a file chosen and the reasons on screen (the empty page is in accessibility.spec.js).
  await page.waitForFunction(() => document.getAnimations().every((animation) =>
    animation.playState !== 'running' || animation.effect?.getComputedTiming().iterations === Infinity))
  const { violations } = await new AxeBuilder({ page }).include('form[aria-label="Add a base video"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).options({ preload: false }).analyze()
  expect(violations.filter((violation) => ['serious', 'critical'].includes(violation.impact)).map((violation) => violation.id)).toEqual([])
})

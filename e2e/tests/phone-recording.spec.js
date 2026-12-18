import { expect, test } from '../support/test.js'
import { apiSession, publishedVideo, signUpThroughUi, uniqueEmail } from '../support/flows.js'
import { SIDEWAYS, UPRIGHT, cameraLog, previewScale, seriousProblems, videoSize, watchCamera } from '../support/phone.js'

/**
 * FR13.4 (Phase 15): recording on an Android phone. Runs in the phone-chromium project only: a
 * Pixel 7 profile (touch, 412×915) with two fake cameras (playwright.config.js). Desktop
 * recording is covered, unchanged, by record-submit.spec.js.
 */

const startButton = (page) => page.getByRole('button', { name: /^(● )?(Start recording|Record again)$/ })
const recordButton = (page) => page.getByRole('button', { name: 'Record', exact: true })
const stopButton = (page) => page.getByRole('button', { name: 'Stop recording' })

async function contributorOnWatchPage(page, request, playwright, testInfo, label) {
  const { video } = await publishedVideo(playwright, `${label}-${Date.now()}`)
  await signUpThroughUi(page, request, { email: uniqueEmail(`${label}-${testInfo.project.name}`), firstName: 'Ayesha' })
  await page.goto(`/watch?v=${video.id}`)
  return video
}

/**
 * Records for a moment in the camera view and stops. Phase 16 (B1, the owner's change): the take is
 * then reviewed inside the same full-screen view, which stays open.
 */
async function recordTake(page) {
  await recordButton(page).click()
  await expect(stopButton(page)).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText(/Recording 00:0[2-9]/)).toBeVisible({ timeout: 15_000 })
  await stopButton(page).click()
  const take = page.getByLabel('Your recording')
  await expect(take).toBeVisible()
  await expect(page.locator('.recorder')).toHaveClass(/is-camera-view/)
  await expect(page.getByRole('button', { name: /Submit & next/ })).toBeInViewport({ ratio: 1 })
  return take
}

test('FR13.4: on a phone the camera fills the screen with the example in a corner; the take is portrait, the screen stays awake, and it is submitted', async ({ page, request, playwright }, testInfo) => {
  test.setTimeout(120_000)
  await watchCamera(page)
  const video = await contributorOnWatchPage(page, request, playwright, testInfo, 'phone-record')

  await startButton(page).click()
  await expect(recordButton(page)).toBeFocused()
  // Phone constraints: portrait 720×1280 from the front camera, no sound.
  expect(await cameraLog(page)).toEqual(['request user'])

  const viewport = page.viewportSize()
  const stage = await page.locator('.recorder-stage').boundingBox()
  expect(stage).toMatchObject({ x: 0, y: 0, width: viewport.width })
  expect(stage.height).toBeGreaterThanOrEqual(viewport.height - 1)
  const example = await page.locator('.base-player').boundingBox()
  expect(example.width).toBeLessThanOrEqual(viewport.width * 0.35)
  expect(example.x + example.width).toBeGreaterThan(viewport.width - 40)
  expect(example.y).toBeLessThan(40)
  const bar = await page.locator('.phone-camera-bar').boundingBox()
  expect(bar.y + bar.height).toBeCloseTo(viewport.height, 0)
  for (const button of await page.locator('.phone-camera-bar button').all()) {
    const box = await button.boundingBox()
    expect(Math.min(box.width, box.height), await button.textContent()).toBeGreaterThanOrEqual(44)
  }
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe('hidden')
  // The front camera preview is mirrored, as a mirror would be.
  expect(await previewScale(page)).toBeLessThan(0)

  await page.getByRole('button', { name: 'Hide example' }).click()
  await expect(page.locator('.base-player')).toBeHidden()
  await page.getByRole('button', { name: 'Show example' }).click()
  await expect(page.locator('.base-player')).toBeVisible()

  const take = await recordTake(page)
  expect(await page.evaluate(() => window.__camera.wakeLocks)).toBeGreaterThanOrEqual(1)
  const size = await videoSize(take)
  expect(size.height, `recording ${size.width}×${size.height}`).toBeGreaterThan(size.width)

  // C9.4/C9.8: the trim opens as a sheet under the take, which stays visible above it.
  await page.getByRole('button', { name: 'Trim' }).click()
  const sheet = page.getByRole('group', { name: 'Trim and mirror' })
  const sheetBox = await sheet.boundingBox()
  const takeBox = await take.boundingBox()
  expect(sheetBox.y + sheetBox.height).toBeCloseTo(viewport.height, 0)
  expect(takeBox.y).toBeLessThan(sheetBox.y)
  await page.getByLabel('Trim start').fill('0.2')
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: /Submit & next/ }).click()
  // One video in this category: "Category done", the camera off and the page scrolls again.
  await expect(page.getByText(/You've recorded every sign in/)).toBeVisible()
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe('hidden')
  await page.getByRole('button', { name: 'Upload now' }).click()
  await expect(page.getByText('✓ Recording submitted')).toBeVisible({ timeout: 30_000 })
  await page.goto(`/watch?v=${video.id}`)
  await expect(page.getByRole('status', { name: /seconds until you can record again/ })).toBeVisible({ timeout: 30_000 })

  const admin = await apiSession(playwright)
  const listed = await admin.get('/api/v1/admin/submissions', { params: { videoId: video.id } })
  const [item] = (await listed.json()).data.items
  await admin.dispose()
  expect(item).toMatchObject({ source: 'camera', mirrored: false })
})

// Phase 16 (A2, the owner's change): the fallback crop is 3:4, not 9:16.
test('FR13.4/A2: a phone camera that answers in landscape is cropped to 3:4, so the recording is still portrait', async ({ page, request, playwright }, testInfo) => {
  test.setTimeout(120_000)
  await watchCamera(page, { landscape: true })
  await contributorOnWatchPage(page, request, playwright, testInfo, 'phone-crop')
  await startButton(page).click()
  const preview = page.getByLabel('Live camera preview')
  await expect.poll(async () => { const { width, height } = await videoSize(preview); return height > width }).toBe(true)
  const size = await videoSize(await recordTake(page))
  expect(size.height, `recording ${size.width}×${size.height}`).toBeGreaterThan(size.width)
  expect(size.width / size.height).toBeCloseTo(3 / 4, 1)
  // Phase 16 (B4, the owner's change): the camera stays on after the take, for the next sign.
  expect(await cameraLog(page)).toEqual(['request user'])
  // Leaving recording ("Category done" here) turns the camera itself off, not only the canvas.
  await page.getByRole('button', { name: /Submit & next/ }).click()
  await expect(page.getByText(/You've recorded every sign in/)).toBeVisible()
  expect(await cameraLog(page)).toEqual(['request user', 'stop user'])
})

test('FR13.4: Switch camera stops the old camera first, shows the back camera unmirrored, is off during a take, and is remembered for the session', async ({ page, request, playwright }, testInfo) => {
  test.setTimeout(120_000)
  await watchCamera(page)
  const video = await contributorOnWatchPage(page, request, playwright, testInfo, 'phone-switch')
  await startButton(page).click()
  const switchCamera = page.getByRole('button', { name: 'Switch camera' })
  await expect(switchCamera).toBeEnabled()
  await switchCamera.click()
  await expect.poll(() => cameraLog(page)).toEqual(['request user', 'stop user', 'request environment'])
  await expect.poll(() => previewScale(page)).toBeGreaterThan(0)

  await recordButton(page).click()
  await expect(stopButton(page)).toBeVisible({ timeout: 15_000 })
  await expect(switchCamera).toBeDisabled()
  await expect(switchCamera).toHaveAccessibleDescription('You can switch cameras before you record or between takes.')
  await stopButton(page).click()
  await expect(page.getByLabel('Your recording')).toBeVisible()

  // Between takes the camera can be switched again; a new page in this tab starts on the back camera.
  await page.goto(`/watch?v=${video.id}`)
  await startButton(page).click()
  await expect(recordButton(page)).toBeVisible()
  expect((await cameraLog(page)).at(-1)).toBe('request environment')
  await expect(switchCamera).toBeEnabled()
  await page.getByRole('button', { name: 'Close camera' }).click()
  await expect(page.locator('.recorder')).not.toHaveClass(/is-camera-view/)
  expect((await cameraLog(page)).at(-1)).toBe('stop environment')
})

test('FR13.4: a sideways phone cannot record: the message shows, Record is disabled and the countdown waits until it is upright', async ({ page, request, playwright }, testInfo) => {
  test.setTimeout(120_000)
  await watchCamera(page)
  await contributorOnWatchPage(page, request, playwright, testInfo, 'phone-sideways')
  await startButton(page).click()
  await expect(recordButton(page)).toBeEnabled()

  await page.setViewportSize(SIDEWAYS)
  await expect(page.getByText('Turn your phone upright to record')).toBeVisible()
  await expect(recordButton(page)).toBeDisabled()
  await expect(recordButton(page)).toHaveAccessibleDescription('Turn your phone upright to record')

  await page.setViewportSize(UPRIGHT)
  await recordButton(page).click()
  await expect(page.getByText('Get ready')).toBeVisible()
  await page.setViewportSize(SIDEWAYS)
  const held = await page.locator('.recorder-countdown strong').textContent()
  // Longer than the whole three-second countdown: nothing moves while the phone is sideways.
  await page.waitForTimeout(4_000)
  await expect(page.locator('.recorder-countdown strong')).toHaveText(held)
  await expect(stopButton(page)).toHaveCount(0)

  await page.setViewportSize(UPRIGHT)
  await expect(stopButton(page)).toBeVisible({ timeout: 10_000 })
  await stopButton(page).click()
})

test('QA-20: the full-screen camera view has no serious accessibility problems', async ({ page, request, playwright }, testInfo) => {
  test.setTimeout(120_000)
  await contributorOnWatchPage(page, request, playwright, testInfo, 'phone-a11y')
  await startButton(page).click()
  await expect(recordButton(page)).toBeVisible()
  expect(await seriousProblems(page), 'camera view, before recording').toEqual([])
  await recordButton(page).click()
  await expect(stopButton(page)).toBeVisible({ timeout: 15_000 })
  expect(await seriousProblems(page), 'camera view, recording').toEqual([])
  await stopButton(page).click()
  // Phase 16 (B1): the review in the same view, and with the trim sheet open.
  await expect(page.getByRole('button', { name: /Submit & next/ })).toBeVisible()
  expect(await seriousProblems(page), 'camera view, review').toEqual([])
  await page.getByRole('button', { name: 'Trim' }).click()
  expect(await seriousProblems(page), 'camera view, trim').toEqual([])
})

test('A1/A2: ?camdebug=1 shows what the camera sends; the phone asks for the camera\'s own picture (no aspect ratio, resizeMode none)', async ({ page, request, playwright }, testInfo) => {
  test.setTimeout(120_000)
  await watchCamera(page)
  const video = await contributorOnWatchPage(page, request, playwright, testInfo, 'phone-camdebug')
  // Without the flag there is no readout.
  await startButton(page).click()
  await expect(recordButton(page)).toBeVisible()
  await expect(page.getByLabel('Camera diagnostics')).toHaveCount(0)
  await page.getByRole('button', { name: 'Close camera' }).click()

  await page.goto(`/watch?v=${video.id}&camdebug=1`)
  await startButton(page).click()
  const readout = page.getByTestId('camera-debug-text')
  await expect(readout).toContainText('Camera settings')
  await expect(readout).toContainText(/Canvas crop: (on \(3:4\), keeps \d+% of the width|off)/)
  await expect(readout).toContainText('Device pixel ratio:')
  const [asked] = await page.evaluate(() => window.__camera.requests)
  expect(asked.video).toEqual({ facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, resizeMode: { ideal: 'none' } })
  const text = await readout.textContent()
  // PHASE-16.md reports which path each phone profile takes: this is the evidence.
  testInfo.annotations.push({ type: 'camera path', description: text.split('\n').filter((line) => /width:|height:|resizeMode:|Canvas crop/.test(line)).slice(0, 4).concat(text.match(/Canvas crop: .*/)).join(' | ') })
  await testInfo.attach('camera-readout.txt', { body: text, contentType: 'text/plain' })
  for (const button of await page.locator('.camera-debug button').all()) {
    const box = await button.boundingBox()
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
  }
})

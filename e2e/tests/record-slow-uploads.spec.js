import { expect, test } from '../support/test.js'
import { apiSession, publishedCategory, signUpThroughUi, uniqueEmail } from '../support/flows.js'

/**
 * Phase 16 follow-up (Q5): Submit & next never waits on a slow connection. Every upload hangs (the
 * request is held and never answered), and the contributor still records and submits four signs in
 * a row: Submit & next stays enabled, the next sign opens each time, and the takes wait in the
 * upload corner (one uploading, the rest waiting, the last held for Undo). When the connection
 * comes back, all four reach the server.
 *
 * Chromium only: it is the desktop project with a fake camera (playwright.config.js).
 */

test.use({ viewport: { width: 1366, height: 768 } })

test('Q5: with every upload hanging, four signs are still submitted in a row, and all four arrive once the connection is back', async ({ page, request, playwright, browserName }, testInfo) => {
  test.skip(browserName !== 'chromium', 'Recording needs the fake camera, which only the Chromium project has (playwright.config.js).')
  test.setTimeout(180_000)
  const { categoryId, videos } = await publishedCategory(playwright, `slow-${testInfo.project.name}-${Date.now()}`, 5)
  const signs = videos.slice(0, 4)
  await signUpThroughUi(page, request, { email: uniqueEmail(`slow-${testInfo.project.name}`), firstName: 'Sana' })

  // The uploads hang: each request is held here, unanswered, until the connection "comes back".
  const held = []
  let connected = false
  await page.route('**/api/v1/submissions', async (route) => {
    if (route.request().method() !== 'POST' || connected) return route.fallback()
    held.push(route)
  })

  await page.goto(`/library/${categoryId}`)
  await page.getByRole('link', { name: `Start recording: ${signs[0].title}` }).click()

  for (const [index, video] of signs.entries()) {
    await expect(page.getByRole('heading', { level: 1, name: video.title })).toBeVisible()
    await page.getByRole('button', { name: /Start recording/ }).click()
    const stop = page.getByRole('button', { name: /Stop recording/ })
    await expect(stop).toBeVisible({ timeout: 15_000 })
    await page.waitForTimeout(1_200)
    await stop.click()
    const submit = page.getByRole('button', { name: /Submit & next/ })
    // Never "the upload queue is full", however slow the uploads are.
    await expect(submit, `Submit & next for sign ${index + 1}`).toBeEnabled()
    await expect(page.getByText(/upload queue is full/)).toHaveCount(0)
    await submit.click()
  }

  // The fifth sign is open; the four takes wait in the upload corner.
  await expect(page.getByRole('heading', { level: 1, name: videos[4].title })).toBeVisible()
  const corner = page.getByRole('region', { name: 'Recording uploads' })
  await expect(corner.getByText(/starts when the previous upload finishes/)).toHaveCount(2)
  await expect(corner.getByRole('progressbar', { name: `Uploading ${signs[0].title}` })).toBeVisible()
  await expect(corner.getByRole('button', { name: 'Undo' })).toHaveCount(1)
  expect(held, 'only one upload at a time, and it is hanging').toHaveLength(1)

  // The connection comes back: the hanging request is sent on, and the rest follow one by one.
  connected = true
  await held[0].fallback()
  await corner.getByRole('button', { name: 'Upload now' }).click()
  const admin = await apiSession(playwright)
  await expect.poll(async () => {
    const listed = await admin.get('/api/v1/admin/submissions', { params: { categoryId } })
    return (await listed.json()).data.items.map((item) => item.videoId).sort()
  }, { timeout: 60_000 }).toEqual(signs.map((video) => video.id).sort())
  await admin.dispose()
})

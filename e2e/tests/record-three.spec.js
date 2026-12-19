import { expect, test } from '../support/test.js'
import { apiSession, publishedCategory, signUpThroughUi, uniqueEmail } from '../support/flows.js'

/**
 * B7 (Phase 16): on a desktop (1366×768), three signs in a row. From the category's "Start
 * recording", each sign takes three clicks (Start recording, Stop recording, Submit & next), every
 * one of them on screen without scrolling, and the editor page is never opened. The taps are
 * counted for PHASE-16.md.
 *
 * Chromium only: it is the desktop project with a fake camera (playwright.config.js).
 */

test.use({ viewport: { width: 1366, height: 768 } })

test('B7: three signs in a row on a desktop: 3 clicks each, no scrolling, no editor page', async ({ page, request, playwright, browserName }, testInfo) => {
  test.skip(browserName !== 'chromium', 'Recording needs the fake camera, which only the Chromium project has (playwright.config.js).')
  test.setTimeout(150_000)
  const { categoryId, videos } = await publishedCategory(playwright, `three-${testInfo.project.name}-${Date.now()}`, 3)
  await signUpThroughUi(page, request, { email: uniqueEmail(`three-${testInfo.project.name}`), firstName: 'Zara' })
  const addresses = []
  page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) addresses.push(frame.url()) })

  // Each click is where a person would click: the whole control already on screen, pressed in its
  // middle with the mouse (Playwright's own click may scroll the page to retry its checks).
  let taps = 0
  const tap = async (locator) => {
    await expect(locator).toBeInViewport({ ratio: 1 })
    await expect(locator).toBeEnabled()
    // C7: nothing (the upload corner, the example) covers it where it is pressed.
    expect(await locator.evaluate((element) => {
      const box = element.getBoundingClientRect()
      return element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
    }), 'covered where it is pressed').toBe(true)
    const box = await locator.boundingBox()
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    taps += 1
  }

  await page.goto(`/library/${categoryId}`)
  await tap(page.getByRole('link', { name: `Start recording: ${videos[0].title}` }))
  await expect(page).toHaveURL(new RegExp(`/watch\\?v=${videos[0].id}`))
  const start = page.getByRole('button', { name: /Start recording/ })
  await expect(start).toBeFocused()
  const scrollY = await page.evaluate(() => window.scrollY)

  for (const [index, video] of videos.entries()) {
    await expect(page).toHaveURL(new RegExp(`/watch\\?v=${video.id}`))
    await tap(page.getByRole('button', { name: /Start recording/ }))
    const stop = page.getByRole('button', { name: /Stop recording/ })
    await expect(stop).toBeVisible({ timeout: 15_000 })
    await page.waitForTimeout(1_500)
    await tap(stop)
    await expect(page.getByLabel('Your recording')).toBeVisible()
    await tap(page.getByRole('button', { name: /Submit & next/ }))
    if (index < videos.length - 1) await expect(page.getByRole('heading', { level: 1, name: videos[index + 1].title })).toBeVisible()
    expect(await page.evaluate(() => window.scrollY), `scrolled during sign ${index + 1}`).toBe(scrollY)
  }

  await expect(page.getByText(/You've recorded every sign in/)).toBeVisible()
  expect(addresses.filter((address) => address.includes('/watch/edit'))).toEqual([])
  expect(taps).toBe(1 + 3 * videos.length)
  testInfo.annotations.push({ type: 'taps', description: `desktop 1366×768: ${taps} clicks for ${videos.length} signs (1 to open, then 3 per sign), no scrolling` })

  // All three reach the server.
  await page.getByRole('button', { name: 'Upload now' }).click()
  const admin = await apiSession(playwright)
  await expect.poll(async () => {
    const listed = await admin.get('/api/v1/admin/submissions', { params: { categoryId } })
    return (await listed.json()).data.items.length
  }, { timeout: 30_000 }).toBe(3)
  await admin.dispose()
})

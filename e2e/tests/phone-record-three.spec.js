import { expect, test } from '../support/test.js'
import { apiSession, publishedCategory, signUpThroughUi, uniqueEmail } from '../support/flows.js'
import { SMALL, UPRIGHT, cameraLog, watchCamera } from '../support/phone.js'

/**
 * B7 / C9 (Phase 16): on an Android phone, three signs in a row at 360×800 and at 412×915. From the
 * category's "Start recording" the camera view opens by itself; each sign is then Record, Stop,
 * Submit & next, all on screen, with no scrolling and no editor page. The camera stays on between
 * signs (one camera request) and the example shows each new sign. Runs in the phone-chromium
 * project (two fake cameras).
 */

for (const size of [SMALL, UPRIGHT]) {
  test.describe(`${size.width}×${size.height}`, () => {
  test('B7: three signs in a row on a phone at 360×800 and 412×915: 3 taps each, no scrolling, no editor page, one camera request', async ({ page, request, playwright }, testInfo) => {
    test.setTimeout(150_000)
    await page.setViewportSize(size)
    await watchCamera(page)
    const { categoryId, videos } = await publishedCategory(playwright, `phone-three-${size.width}-${Date.now()}`, 3)
    await signUpThroughUi(page, request, { email: uniqueEmail(`phone-three-${size.width}`), firstName: 'Mina' })
    const addresses = []
    page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) addresses.push(frame.url()) })

    // Each tap is where a person would tap: the whole control already on screen, touched in its middle.
    let taps = 0
    const tap = async (locator) => {
      await expect(locator).toBeInViewport({ ratio: 1 })
      await expect(locator).toBeEnabled({ timeout: 60_000 })
      // C7: nothing (the upload corner, the example) covers it where it is pressed.
    expect(await locator.evaluate((element) => {
      const box = element.getBoundingClientRect()
      return element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
    }), 'covered where it is pressed').toBe(true)
    const box = await locator.boundingBox()
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
      taps += 1
    }

    await page.goto(`/library/${categoryId}`)
    await tap(page.getByRole('link', { name: `Start recording: ${videos[0].title}` }))
    // B5: the camera view is already open.
    await expect(page.locator('.recorder')).toHaveClass(/is-camera-view/)
    const record = page.getByRole('button', { name: 'Record', exact: true })

    for (const [index, video] of videos.entries()) {
      await expect(page).toHaveURL(new RegExp(`/watch\\?v=${video.id}`))
      await tap(record)
      const stop = page.getByRole('button', { name: 'Stop recording' })
      await expect(stop).toBeVisible({ timeout: 15_000 })
      await page.waitForTimeout(1_500)
      await tap(stop)
      await expect(page.getByLabel('Your recording')).toBeVisible()
      await tap(page.getByRole('button', { name: /Submit & next/ }))
      if (index < videos.length - 1) {
        // B3: still in the camera view, on the next sign.
        await expect(page).toHaveURL(new RegExp(`/watch\\?v=${videos[index + 1].id}`))
        await expect(page.locator('.recorder')).toHaveClass(/is-camera-view/)
        await expect(record).toBeVisible()
      }
      expect(await page.evaluate(() => window.scrollY), `scrolled during sign ${index + 1}`).toBe(0)
    }

    await expect(page.getByText(/You've recorded every sign in/)).toBeVisible()
    expect(addresses.filter((address) => address.includes('/watch/edit'))).toEqual([])
    expect(taps).toBe(1 + 3 * videos.length)
    // B4: one camera, kept on for all three signs, turned off at the end.
    expect(await cameraLog(page)).toEqual(['request user', 'stop user'])
    testInfo.annotations.push({ type: 'taps', description: `phone ${size.width}×${size.height}: ${taps} taps for ${videos.length} signs (1 to open, then 3 per sign), no scrolling` })

    await page.getByRole('button', { name: 'Upload now' }).click()
    const admin = await apiSession(playwright)
    await expect.poll(async () => {
      const listed = await admin.get('/api/v1/admin/submissions', { params: { categoryId } })
      return (await listed.json()).data.items.length
    }, { timeout: 30_000 }).toBe(3)
    await admin.dispose()
  })
  })
}

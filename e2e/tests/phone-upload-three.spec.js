import { fileURLToPath } from 'node:url'
import { expect, test } from '../support/test.js'
import { apiSession, publishedCategory, signUpThroughUi, uniqueEmail } from '../support/flows.js'

/**
 * B6 / B7 (Phase 16): on a phone (Android, and an iPhone, which has no fake camera here), three
 * video files in a row. Each is reviewed in place; "I recorded it myself" is ticked once and stays
 * ticked for the session; Submit & next opens the next sign. No scrolling and no editor page.
 */

const CLIP = fileURLToPath(new URL('../fixtures/clip-with-sound.mp4', import.meta.url))

test('B6/B7: three video files in a row on a phone: the declaration is ticked once, no scrolling, no editor page', async ({ page, request, playwright }, testInfo) => {
  test.setTimeout(240_000)
  const { categoryId, videos } = await publishedCategory(playwright, `upload-three-${testInfo.project.name}-${Date.now()}`, 3)
  await signUpThroughUi(page, request, { email: uniqueEmail(`upload-three-${testInfo.project.name}`), firstName: 'Noor' })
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

  await page.goto(`/watch?v=${videos[0].id}`)
  const declaration = page.getByLabel('This video shows me signing, and I recorded it myself.')
  for (const [index, video] of videos.entries()) {
    await expect(page).toHaveURL(new RegExp(`/watch\\?v=${video.id}`))
    await expect(page.getByRole('heading', { level: 1, name: video.title })).toBeVisible()
    const scrollY = await page.evaluate(() => window.scrollY)
    const chooserOpened = page.waitForEvent('filechooser')
    await tap(page.getByRole('button', { name: 'Upload a video file' }))
    await (await chooserOpened).setFiles(CLIP)
    const submit = page.getByRole('button', { name: /Submit & next/ })
    await expect(submit).toBeVisible()
    if (index === 0) {
      await expect(declaration).not.toBeChecked()
      await tap(declaration)
      await page.getByRole('button', { name: 'Got it' }).click()
    } else {
      // B6: ticked once, it stays ticked for the session (and is still sent with each file).
      await expect(declaration).toBeChecked()
    }
    // With two files still converting, Submit & next waits until one is done (the click waits too).
    await tap(submit)
    expect(await page.evaluate(() => window.scrollY), `scrolled during file ${index + 1}`).toBe(scrollY)
  }

  await expect(page.getByText(/You've recorded every sign in/)).toBeVisible()
  expect(addresses.filter((address) => address.includes('/watch/edit'))).toEqual([])
  testInfo.annotations.push({ type: 'taps', description: `${testInfo.project.name}: ${taps} taps for ${videos.length} files (Upload a video file and Submit & next each, plus the tick once), not counting the file picker` })

  await page.getByRole('button', { name: 'Upload now' }).click()
  const admin = await apiSession(playwright)
  await expect.poll(async () => {
    const listed = await admin.get('/api/v1/admin/submissions', { params: { categoryId } })
    return (await listed.json()).data.items.filter((item) => item.source === 'upload').length
  }, { timeout: 120_000 }).toBe(3)
  await admin.dispose()
})

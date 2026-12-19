import { fileURLToPath } from 'node:url'
import { expect, test } from '../support/test.js'
import { ADMIN, publishedVideo, signUpThroughUi, uniqueEmail } from '../support/flows.js'
import { SMALL, UPRIGHT, layoutProblems, seriousProblems, tapAndTextProblems } from '../support/phone.js'

/**
 * FR13.4 / QA-20 (Phase 15): every page a contributor uses, at 360×800 and 412×915, in an Android
 * phone (Chromium) and an iPhone (WebKit): no sideways scrolling, nothing cut off at the edge,
 * buttons and fields at least 44×44 px, and no serious accessibility problem (axe). A chosen file's
 * review, and the editor page, are checked in both browsers.
 */

const CLIP = fileURLToPath(new URL('../fixtures/clip-with-sound.mp4', import.meta.url))
const SIZES = [SMALL, UPRIGHT]
// Phase 16 (C1): /about, /policy and /contact are pages of their own now.
const SIGNED_OUT = ['/', '/login', '/signup', '/forgot-password', '/faq', '/demo', '/about', '/policy', '/contact']

async function eachSize(page, paths, check) {
  const found = {}
  for (const size of SIZES) {
    await page.setViewportSize(size)
    for (const path of paths) {
      if (path) await page.goto(path)
      const problems = await check(page)
      if (problems.length) found[`${size.width}×${size.height} ${path || page.url()}`] = problems
    }
  }
  return found
}

async function contributorPages(page, request, playwright, testInfo, label) {
  const { categoryId, video } = await publishedVideo(playwright, `${label}-${testInfo.project.name}-${Date.now()}`)
  await page.setViewportSize(UPRIGHT)
  await signUpThroughUi(page, request, { email: uniqueEmail(`${label}-${testInfo.project.name}`), firstName: 'Zara' })
  return { video, paths: ['/home', `/library/${categoryId}`, `/watch?v=${video.id}`, '/profile'] }
}

/**
 * Phase 16 (B6): a chosen file is reviewed in place, on the watch page. The editor page is still
 * there as a deep link, so it is opened from the review (in the app, so the file kept in memory
 * is not lost to a reload) and checked too.
 */
async function openReview(page, video) {
  await page.goto(`/watch?v=${video.id}`)
  await page.getByLabel('Video file to upload').setInputFiles(CLIP)
  await expect(page.getByRole('button', { name: /Submit & next/ })).toBeVisible()
}
async function openEditor(page, video) {
  await page.evaluate((address) => {
    window.history.pushState({}, '', address)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, `/watch/edit?v=${video.id}`)
  await expect(page.getByText('Edit your video')).toBeVisible()
}

test('FR13.4: every contributor page fits 360×800 and 412×915: no sideways scrolling, nothing cut off, and 44 px tap targets', async ({ page, request, playwright }, testInfo) => {
  test.setTimeout(180_000)
  const signedOut = await eachSize(page, SIGNED_OUT, layoutProblems)
  const { video, paths } = await contributorPages(page, request, playwright, testInfo, 'phone-fit')
  const signedIn = await eachSize(page, paths, layoutProblems)
  await openReview(page, video)
  const review = await eachSize(page, [null], layoutProblems)
  await openEditor(page, video)
  const editor = await eachSize(page, [null], layoutProblems)
  expect({ ...signedOut, ...signedIn, ...review, ...editor }, 'layout problems at phone size').toEqual({})
})

test('QA-20: every contributor page has no serious accessibility problems at 360×800 and 412×915', async ({ page, request, playwright }, testInfo) => {
  test.setTimeout(180_000)
  const signedOut = await eachSize(page, SIGNED_OUT, seriousProblems)
  const { video, paths } = await contributorPages(page, request, playwright, testInfo, 'phone-axe')
  const signedIn = await eachSize(page, paths, seriousProblems)
  await openReview(page, video)
  const review = await eachSize(page, [null], seriousProblems)
  await openEditor(page, video)
  const editor = await eachSize(page, [null], seriousProblems)
  expect({ ...signedOut, ...signedIn, ...review, ...editor }, 'serious accessibility problems at phone size').toEqual({})
})

test('FR13.4: the pages still fit a phone when the site fonts have not loaded and a wide fallback font is drawn', async ({ page, request, playwright }, testInfo) => {
  test.setTimeout(180_000)
  // The E2E runs stub Google Fonts (support/test.js), so pages are drawn in the machine's fallback
  // font; Windows' fallbacks are narrow. This forces a wide one (Verdana, or DejaVu Sans on Linux,
  // the same design), as a slow or blocked font download would on some devices.
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style')
    style.textContent = '*, *::before, *::after { font-family: Verdana, "DejaVu Sans", sans-serif !important; }'
    document.head.append(style)
  }))
  const signedOut = await eachSize(page, SIGNED_OUT, layoutProblems)
  const { paths } = await contributorPages(page, request, playwright, testInfo, 'phone-font')
  const signedIn = await eachSize(page, paths, layoutProblems)
  expect({ ...signedOut, ...signedIn }, 'layout problems with a wide fallback font').toEqual({})
})

test('C6: on a phone every link, checkbox label and menu is 44 px to tap, no text is under 14 px, and fields are 16 px', async ({ page, request, playwright }, testInfo) => {
  test.setTimeout(180_000)
  const signedOut = await eachSize(page, SIGNED_OUT, tapAndTextProblems)
  const { video, paths } = await contributorPages(page, request, playwright, testInfo, 'phone-taps')
  const signedIn = await eachSize(page, paths, tapAndTextProblems)
  await openReview(page, video)
  const review = await eachSize(page, [null], tapAndTextProblems)
  expect({ ...signedOut, ...signedIn, ...review }, 'small targets or text on a phone').toEqual({})
})

const webm = () => Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(3000, 7)])

test('C7: every admin page fits 360×800 and 412×915: tables scroll inside their own box, the page never scrolls sideways', async ({ page, request, playwright }, testInfo) => {
  test.setTimeout(180_000)
  // Every admin table has at least one row (a category, a video, a contributor, a submission), so
  // the row buttons are checked whatever other tests have left in the database.
  const { video } = await publishedVideo(playwright, `phone-admin-${testInfo.project.name}-${Date.now()}`)
  await page.setViewportSize(UPRIGHT)
  await signUpThroughUi(page, request, { email: uniqueEmail(`phone-admin-${testInfo.project.name}`), firstName: 'Rida' })
  const sent = await page.request.post('/api/v1/submissions', {
    multipart: { videoId: video.id, trimStart: '0', trimEnd: '2', duration: '3', mirrored: 'false', recording: { name: 'take.webm', mimeType: 'video/webm', buffer: webm() } },
  })
  expect(sent.status(), await sent.text()).toBe(201)
  await page.context().clearCookies()
  await page.goto('/login')
  await page.getByLabel('Email address').fill(ADMIN.email)
  await page.getByLabel('Password', { exact: true }).fill(ADMIN.password)
  await page.getByRole('button', { name: /log in/i }).click()
  await expect(page).not.toHaveURL(/\/login/)
  const admin = ['/admin', '/admin/users', '/admin/videos', '/admin/categories', '/admin/submissions', '/admin/messages', '/admin/activity']
  const found = await eachSize(page, admin, async (current) => {
    const problems = await layoutProblems(current)
    // Every table sits in a box that scrolls sideways on its own.
    const loose = await current.evaluate(() => [...document.querySelectorAll('main table')]
      .filter((table) => !['auto', 'scroll'].includes(getComputedStyle(table.parentElement).overflowX))
      .map((table) => table.className))
    return [...problems, ...loose.map((name) => `table not in a scrolling box: ${name}`)]
  })
  expect(found, 'admin pages at phone size').toEqual({})
})

import { fileURLToPath } from 'node:url'
import { expect, test } from '../support/test.js'
import { publishedVideo, signUpThroughUi, uniqueEmail } from '../support/flows.js'
import { SMALL, UPRIGHT, layoutProblems, seriousProblems } from '../support/phone.js'

/**
 * FR13.4 / QA-20 (Phase 15): every page a contributor uses, at 360×800 and 412×915, in an Android
 * phone (Chromium) and an iPhone (WebKit): no sideways scrolling, nothing cut off at the edge,
 * buttons and fields at least 44×44 px, and no serious accessibility problem (axe). The editor is
 * reached by uploading a file, so it is checked in both browsers.
 */

const CLIP = fileURLToPath(new URL('../fixtures/clip-with-sound.mp4', import.meta.url))
const SIZES = [SMALL, UPRIGHT]
const SIGNED_OUT = ['/', '/login', '/signup', '/forgot-password', '/faq', '/demo']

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

/** The editor, with a chosen file (kept in memory, so it is checked without reloading). */
async function openEditor(page, video) {
  await page.goto(`/watch?v=${video.id}`)
  await page.getByLabel('Video file to upload').setInputFiles(CLIP)
  await expect(page).toHaveURL(/\/watch\/edit/)
  await expect(page.getByText('Edit your video')).toBeVisible()
}

test('FR13.4: every contributor page fits 360×800 and 412×915: no sideways scrolling, nothing cut off, and 44 px tap targets', async ({ page, request, playwright }, testInfo) => {
  test.setTimeout(180_000)
  const signedOut = await eachSize(page, SIGNED_OUT, layoutProblems)
  const { video, paths } = await contributorPages(page, request, playwright, testInfo, 'phone-fit')
  const signedIn = await eachSize(page, paths, layoutProblems)
  await openEditor(page, video)
  const editor = await eachSize(page, [null], layoutProblems)
  expect({ ...signedOut, ...signedIn, ...editor }, 'layout problems at phone size').toEqual({})
})

test('QA-20: every contributor page has no serious accessibility problems at 360×800 and 412×915', async ({ page, request, playwright }, testInfo) => {
  test.setTimeout(180_000)
  const signedOut = await eachSize(page, SIGNED_OUT, seriousProblems)
  const { video, paths } = await contributorPages(page, request, playwright, testInfo, 'phone-axe')
  const signedIn = await eachSize(page, paths, seriousProblems)
  await openEditor(page, video)
  const editor = await eachSize(page, [null], seriousProblems)
  expect({ ...signedOut, ...signedIn, ...editor }, 'serious accessibility problems at phone size').toEqual({})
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

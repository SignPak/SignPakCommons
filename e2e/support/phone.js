import AxeBuilder from '@axe-core/playwright'
import { expect } from '@playwright/test'

/** Phase 15: helpers for the phone specs (phone-*.spec.js, run in the phone projects only). */

export const UPRIGHT = { width: 412, height: 915 }
export const SMALL = { width: 360, height: 800 }
export const SIDEWAYS = { width: 915, height: 412 }

/**
 * Logs camera use into window.__camera before any page script runs: each getUserMedia request
 * (with the facing asked for), each camera track stopped, and each Wake Lock request. With
 * `landscape`, the camera answers 1280×720 whatever is asked, like a phone that ignores the
 * portrait request.
 */
export async function watchCamera(page, { landscape = false } = {}) {
  await page.addInitScript((forceLandscape) => {
    const camera = { log: [], wakeLocks: 0, requests: [] }
    window.__camera = camera
    const media = navigator.mediaDevices
    const getUserMedia = media.getUserMedia.bind(media)
    media.getUserMedia = async (constraints) => {
      const facing = constraints?.video?.facingMode ?? 'none'
      camera.log.push(`request ${facing}`)
      // Phase 16 (A2): what was asked for, to check the phone request has no forced shape.
      camera.requests.push(JSON.parse(JSON.stringify(constraints ?? null)))
      const stream = await getUserMedia(forceLandscape ? { video: { width: { exact: 1280 }, height: { exact: 720 } }, audio: false } : constraints)
      for (const track of stream.getVideoTracks()) {
        const stop = track.stop.bind(track)
        track.stop = () => {
          if (track.readyState === 'live') camera.log.push(`stop ${facing}`)
          stop()
        }
      }
      return stream
    }
    if (navigator.wakeLock) {
      const request = navigator.wakeLock.request.bind(navigator.wakeLock)
      navigator.wakeLock.request = (type) => {
        camera.wakeLocks += 1
        return request(type)
      }
    }
  }, landscape)
}

export const cameraLog = (page) => page.evaluate(() => window.__camera.log)

/** The horizontal scale of the live preview: negative when it is shown mirrored. */
export const previewScale = (page) => page.getByLabel('Live camera preview').evaluate((element) => {
  const { scale, transform } = getComputedStyle(element)
  if (scale && scale !== 'none') return Number.parseFloat(scale)
  if (transform && transform !== 'none') return new DOMMatrixReadOnly(transform).a
  return 1
})

/** The width and height of a <video>'s picture, once known. */
export const videoSize = (locator) => locator.evaluate((element) => new Promise((resolve) => {
  const done = () => resolve({ width: element.videoWidth, height: element.videoHeight })
  if (element.readyState >= 1 && element.videoWidth) done()
  else element.addEventListener('loadedmetadata', done, { once: true })
}))

/** Serious and critical axe problems on the current page (WCAG 2.1 A and AA), as short lines. */
export async function seriousProblems(page) {
  await expect(page.locator('main').first()).toBeVisible()
  await expect(page.locator('.boot')).toHaveCount(0)
  await expect(page.getByText('Checking your session…')).toHaveCount(0)
  await expect(page.getByText(/^Loading/).filter({ visible: true })).toHaveCount(0)
  await page.waitForFunction(() => document.getAnimations().every((animation) =>
    animation.playState !== 'running' || animation.effect?.getComputedTiming().iterations === Infinity))
  // preload: false, as in accessibility.spec.js: the CSP rightly blocks axe fetching Google Fonts.
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).options({ preload: false }).analyze()
  return violations
    .filter((violation) => ['serious', 'critical'].includes(violation.impact))
    .flatMap((violation) => violation.nodes.slice(0, 3).map((node) => `${violation.id} (${violation.impact}) ${node.target.join(' ')}: ${node.html.slice(0, 160)}`))
}

/**
 * What doesn't fit a phone screen: sideways scrolling, visible content that runs past the right
 * edge (the page clips it), and buttons and form controls smaller than 44×44 px.
 */
export async function layoutProblems(page) {
  await expect(page.locator('main').first()).toBeVisible()
  await expect(page.locator('.boot')).toHaveCount(0)
  return page.evaluate(() => {
    const problems = []
    const root = document.scrollingElement
    if (root.scrollWidth > root.clientWidth + 1) problems.push(`scrolls sideways: ${root.scrollWidth}px content in ${root.clientWidth}px`)
    const visible = (element) => {
      const style = getComputedStyle(element)
      const box = element.getBoundingClientRect()
      return style.visibility !== 'hidden' && style.display !== 'none' && box.width > 0 && box.height > 0
    }
    // Inside something that scrolls or clips on purpose (a video frame, a scrolling list), overflow is fine.
    const clipped = (element) => {
      for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        if (parent.classList.contains('app')) return false
        const { overflowX } = getComputedStyle(parent)
        if (['auto', 'scroll', 'hidden', 'clip'].includes(overflowX)) return true
      }
      return false
    }
    const label = (element) => `${element.tagName.toLowerCase()}${element.className && typeof element.className === 'string' ? `.${element.className.trim().split(/\s+/).join('.')}` : ''} "${(element.getAttribute('aria-label') || element.textContent || '').trim().slice(0, 40)}"`
    for (const element of document.querySelectorAll('main *, header *, footer *')) {
      if (!visible(element) || clipped(element)) continue
      const box = element.getBoundingClientRect()
      if (box.right > innerWidth + 1 || box.left < -1) problems.push(`past the edge (${Math.round(box.left)}–${Math.round(box.right)} of ${innerWidth}px): ${label(element)}`)
    }
    const controls = 'button, select, input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="range"]), [role="button"]'
    for (const element of document.querySelectorAll(controls)) {
      if (!visible(element) || element.closest('.sr-only')) continue
      const box = element.getBoundingClientRect()
      if (box.height < 43.5 || box.width < 43.5) problems.push(`tap target ${Math.round(box.width)}×${Math.round(box.height)}px: ${label(element)}`)
    }
    return [...new Set(problems)]
  })
}

/**
 * Phase 16 (C6), on a phone: every link that stands on its own (the logo, Back, menu and footer
 * links, "How it works"), every inline link (the FAQ's), and every checkbox or radio label is at
 * least 44×44 px to tap; no text is under 14 px; and fields are at least 16 px, so iOS does not
 * zoom into them.
 */
export async function tapAndTextProblems(page) {
  await expect(page.locator('main').first()).toBeVisible()
  await expect(page.locator('.boot')).toHaveCount(0)
  return page.evaluate(() => {
    const problems = []
    const visible = (element) => {
      const style = getComputedStyle(element)
      const box = element.getBoundingClientRect()
      return style.visibility !== 'hidden' && style.display !== 'none' && box.width > 0 && box.height > 0 && !element.closest('.sr-only, [aria-hidden="true"]')
    }
    const label = (element) => `${element.tagName.toLowerCase()}${element.className && typeof element.className === 'string' ? `.${element.className.trim().split(/\s+/).join('.')}` : ''} "${(element.getAttribute('aria-label') || element.textContent || '').trim().slice(0, 40)}"`
    const targets = 'a[href], label:has(input[type="checkbox"]), label:has(input[type="radio"]), summary'
    for (const element of document.querySelectorAll(targets)) {
      if (!visible(element)) continue
      const boxes = [...element.getClientRects()]
      const height = Math.max(...boxes.map((box) => box.height))
      const width = boxes.reduce((sum, box) => sum + box.width, 0)
      if (height < 43.5 || width < 43.5) problems.push(`tap target ${Math.round(width)}×${Math.round(height)}px: ${label(element)}`)
    }
    for (const element of document.querySelectorAll('main *, header *, footer *')) {
      if (!visible(element)) continue
      const text = [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim())
      if (text && parseFloat(getComputedStyle(element).fontSize) < 13.9) problems.push(`text ${getComputedStyle(element).fontSize}: ${label(element)}`)
    }
    for (const element of document.querySelectorAll('input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):not([type="hidden"]), select, textarea')) {
      if (visible(element) && parseFloat(getComputedStyle(element).fontSize) < 16) problems.push(`field text ${getComputedStyle(element).fontSize}: ${label(element)}`)
    }
    return [...new Set(problems)]
  })
}

import { expect, test } from '../support/test.js'

/**
 * Phase 16, Part C: the landing page is short (C1), the cyan circle no longer covers the hero
 * photo (C3), and "Contribute for a purpose." never leaves "a" or "purpose." on a line alone (C4).
 */

const pageHeight = (page) => page.evaluate(() => document.scrollingElement.scrollHeight)

async function openLanding(page, size) {
  await page.setViewportSize(size)
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

test('C1: the landing page is under 3 screens tall at 360×800 and under 2 at 1440×900', async ({ page }, testInfo) => {
  const heights = {}
  for (const [size, screens] of [[{ width: 360, height: 800 }, 3], [{ width: 1440, height: 900 }, 2]]) {
    await openLanding(page, size)
    const height = await pageHeight(page)
    heights[`${size.width}×${size.height}`] = height
    expect(height, `${size.width}×${size.height}`).toBeLessThan(size.height * screens)
  }
  testInfo.annotations.push({ type: 'landing heights', description: JSON.stringify(heights) })
})

test('C3: the cyan circle sits behind the hero photo, not on it', async ({ page }) => {
  for (const size of [{ width: 360, height: 800 }, { width: 1440, height: 900 }]) {
    await openLanding(page, size)
    const covered = await page.locator('.hero-photo').evaluate((photo) => {
      const box = photo.getBoundingClientRect()
      // The circle was drawn over the photo's top-right corner; that corner must show the photo.
      const hit = document.elementFromPoint(box.right - 30, box.top + 30)
      return hit === photo ? null : `${hit?.className}`
    })
    expect(covered, `${size.width}×${size.height}`).toBeNull()
  }
})

// The E2E runs stub Google Fonts, so the heading is drawn in the machine's fallback font, not
// Barlow Condensed (narrow): Windows' fallback fits "Contribute for a" on one line, Linux's
// DejaVu Sans (much wider) does not. So the line count is not asserted; what must hold in any
// font is that "a" never stands alone, "purpose." is the last line, and nothing leaves the column.
test('C4: "Contribute for a purpose." keeps "for a" together and "purpose." on its own last line at 1280, 1440 and 1920 wide', async ({ page }, testInfo) => {
  const found = {}
  for (const width of [1280, 1440, 1920, 360]) {
    await openLanding(page, { width, height: 900 })
    const lines = await page.getByRole('heading', { level: 1 }).evaluate((heading) => {
      // One rectangle per line for each word: group the words by their top edge.
      const range = document.createRange()
      const rows = new Map()
      const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (const match of node.textContent.matchAll(/\S+/g)) {
          range.setStart(node, match.index)
          range.setEnd(node, match.index + match[0].length)
          const top = Math.round(range.getBoundingClientRect().top)
          rows.set(top, [...(rows.get(top) || []), match[0]])
        }
      }
      return [...rows.entries()].sort(([a], [b]) => a - b).map(([, words]) => words.join(' '))
    })
    found[width] = lines.join(' / ')
    // Two lines where the column is wide enough, three on a narrow phone; never a lone "a".
    expect([['Contribute for a', 'purpose.'], ['Contribute', 'for a', 'purpose.']], `${width} px`).toContainEqual(lines)
    const overflow = await page.getByRole('heading', { level: 1 }).evaluate((heading) => heading.scrollWidth - heading.clientWidth)
    expect(overflow, `${width} px: the title is wider than its column`).toBeLessThanOrEqual(1)
  }
  testInfo.annotations.push({ type: 'hero lines', description: JSON.stringify(found) })
})

import { fileURLToPath } from 'node:url'

export const SCREENS = fileURLToPath(new URL('../../docs/phase-reports/phase-16-screens/', import.meta.url))

/** Saves a screenshot named `name.png`, the whole page or just the screen. */
export async function shot(page, name, { fullPage = false } = {}) {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${SCREENS}${name}.png`, fullPage, animations: 'disabled' })
}

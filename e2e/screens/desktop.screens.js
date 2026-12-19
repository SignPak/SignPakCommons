import { expect, test } from '../support/test.js'
import { ADMIN, publishedCategory, signUpThroughUi, uniqueEmail } from '../support/flows.js'
import { shot } from './shots.js'

test('C8: desktop screens', async ({ page, request, playwright, browser }) => {
  test.setTimeout(240_000)
  for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 800 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(size)
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await shot(page, `desktop-${size.width}-landing`, { fullPage: size.width === 1440 })
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  for (const path of ['about', 'policy', 'contact', 'faq']) {
    await page.goto(`/${path}`)
    await shot(page, `desktop-1440-${path}`)
  }

  const { categoryId, videos } = await publishedCategory(playwright, `screens-desktop-${Date.now()}`, 2)
  await page.setViewportSize({ width: 1366, height: 768 })
  await signUpThroughUi(page, request, { email: uniqueEmail('screens-desktop'), firstName: 'Hina' })
  await page.goto('/home')
  await shot(page, 'desktop-1366-home')
  await page.goto(`/library/${categoryId}`)
  await shot(page, 'desktop-1366-category')
  await page.getByRole('link', { name: `Start recording: ${videos[0].title}` }).click()
  await expect(page.getByRole('button', { name: /Start recording/ })).toBeFocused()
  await shot(page, 'desktop-1366-watch-ready')
  await page.getByRole('button', { name: /Start recording/ }).click()
  await expect(page.getByRole('button', { name: /Stop recording/ })).toBeVisible({ timeout: 15_000 })
  await page.waitForTimeout(1_500)
  await shot(page, 'desktop-1366-recording')
  await page.getByRole('button', { name: /Stop recording/ }).click()
  await expect(page.getByLabel('Your recording')).toBeVisible()
  await shot(page, 'desktop-1366-review')
  await page.getByRole('button', { name: 'Trim' }).click()
  await shot(page, 'desktop-1366-trim')
  await page.getByRole('button', { name: /Submit & next/ }).click()
  await expect(page.getByText('Submitted', { exact: true })).toBeVisible()
  await shot(page, 'desktop-1366-next-sign-undo')

  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const admin = await adminContext.newPage()
  await admin.goto('/login')
  await admin.getByLabel('Email address').fill(ADMIN.email)
  await admin.getByLabel('Password', { exact: true }).fill(ADMIN.password)
  await admin.getByRole('button', { name: /log in/i }).click()
  await expect(admin).not.toHaveURL(/\/login/)
  await admin.goto('/admin/users')
  await shot(admin, 'desktop-1440-admin-users')
  await adminContext.close()
})

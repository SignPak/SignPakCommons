import { expect, test } from '../support/test.js'
import { ADMIN, publishedCategory, signUpThroughUi, uniqueEmail } from '../support/flows.js'
import { SMALL, UPRIGHT } from '../support/phone.js'
import { shot } from './shots.js'

test('C8: phone screens', async ({ page, request, playwright, browser }) => {
  test.setTimeout(300_000)
  for (const size of [SMALL, UPRIGHT]) {
    await page.setViewportSize(size)
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await shot(page, `phone-${size.width}-landing`, { fullPage: true })
  }
  await page.setViewportSize(SMALL)
  for (const path of ['about', 'policy', 'contact', 'faq']) {
    await page.goto(`/${path}`)
    await shot(page, `phone-360-${path}`)
  }

  const { categoryId, videos } = await publishedCategory(playwright, `screens-phone-${Date.now()}`, 2)
  await signUpThroughUi(page, request, { email: uniqueEmail('screens-phone'), firstName: 'Hina' })
  await page.goto('/home')
  // C8: only once the library has loaded: the "Keep contributing" card and its Start recording.
  await expect(page.getByText('Keep contributing ✦')).toBeVisible()
  await expect(page.getByRole('link', { name: /^Start recording: / })).toBeVisible()
  await shot(page, 'phone-360-home')
  await page.goto(`/library/${categoryId}`)
  await shot(page, 'phone-360-category')
  await page.goto(`/watch?v=${videos[0].id}`)
  await expect(page.getByRole('button', { name: /Start recording/ })).toBeVisible()
  await shot(page, 'phone-360-watch')
  await page.getByRole('button', { name: /Start recording/ }).click()
  await expect(page.locator('.recorder')).toHaveClass(/is-camera-view/)
  await shot(page, 'phone-360-camera-view')
  await page.getByRole('button', { name: 'Record', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Stop recording' })).toBeVisible({ timeout: 15_000 })
  await page.waitForTimeout(1_500)
  await shot(page, 'phone-360-recording')
  await page.getByRole('button', { name: 'Stop recording' }).click()
  await expect(page.getByLabel('Your recording')).toBeVisible()
  await shot(page, 'phone-360-review')
  await page.getByRole('button', { name: 'Trim' }).click()
  await shot(page, 'phone-360-trim-sheet')
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: /Submit & next/ }).click()
  await expect(page.getByText('Submitted', { exact: true })).toBeVisible()
  await shot(page, 'phone-360-next-sign-undo')
  await page.setViewportSize(UPRIGHT)
  await shot(page, 'phone-412-camera-view')

  const adminContext = await browser.newContext({ ...test.info().project.use, viewport: SMALL })
  const admin = await adminContext.newPage()
  await admin.goto('/login')
  await admin.getByLabel('Email address').fill(ADMIN.email)
  await admin.getByLabel('Password', { exact: true }).fill(ADMIN.password)
  await admin.getByRole('button', { name: /log in/i }).click()
  await expect(admin).not.toHaveURL(/\/login/)
  await admin.goto('/admin/users')
  await shot(admin, 'phone-360-admin-users')
  await adminContext.close()
})

import { expect, test } from '../support/test.js'

/** Smoke test: the public landing page renders from the production build, in every engine. */
test.describe('landing page', () => {
  test('loads and shows the public sections without page errors', async ({ page }) => {
    const problems = []
    page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`))
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(`console: ${message.text()}`)
    })

    await page.goto('/')

    await expect(page.getByRole('link', { name: 'Log in' }).first()).toBeVisible()
    // Phase 16 (C1): Contact and Policy are pages of their own, linked from the header, and the
    // old #contact and #policy links open them.
    const nav = page.getByRole('navigation', { name: 'Main' })
    if (await nav.isVisible()) {
      await expect(nav.getByRole('link', { name: 'Contact' })).toHaveAttribute('href', '/contact')
      await expect(nav.getByRole('link', { name: 'Policy' })).toHaveAttribute('href', '/policy')
    }
    await page.goto('/#contact')
    await expect(page).toHaveURL(/\/contact$/)
    await expect(page.locator('form.contact-card')).toBeAttached()
    await page.goto('/#policy')
    await expect(page).toHaveURL(/\/policy$/)
    await expect(page.getByRole('heading', { name: /Data & privacy/ })).toBeVisible()
    expect(problems).toEqual([])
  })

  test('the API the site talks to is healthy through the preview proxy', async ({ page }) => {
    const response = await page.request.get('/api/v1/health')
    expect(response.status()).toBe(200)
    expect((await response.json()).data.status).toBe('ok')
  })
})

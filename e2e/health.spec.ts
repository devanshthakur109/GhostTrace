import { test, expect } from '@playwright/test'

test('live checks, manual refresh, setup instructions and small screens', async ({ page }, testInfo) => {
  await page.goto('/#/health')
  await expect(page.getByRole('status')).toHaveText('All systems operational')
  await expect(page.getByText('Healthy', { exact: true })).toHaveCount(3)
  await page.getByLabel('Auto refresh interval').selectOption('0')
  await page.getByRole('button', { name: 'Run checks' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Manual' })).toContainText('Passed')
  await page.getByRole('button', { name: 'Setup guide' }).click()
  await expect(page.getByRole('dialog')).toContainText('npm.cmd run dev')
  await page.getByRole('button', { name: 'Close guide' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.evaluate(() => document.fonts.ready)
  for (const width of [1366, 800, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.screenshot({ path: testInfo.outputPath(`health-${width}.png`), fullPage: true })
  }
})

test('the page distinguishes a database outage from an unreachable API', async ({ page }) => {
  await page.route('**/api/health', route => route.fulfill({
    status: 503, json: { api: 'ok', database: 'unavailable', databaseMs: null },
  }))
  await page.goto('/#/health')
  await expect(page.getByRole('status')).toContainText('Service issue')
  await expect(page.getByText('2 of 3 services healthy')).toBeVisible()
  await expect(page.getByText('Offline')).toBeVisible()
  await page.unroute('**/api/health')
  await page.route('**/api/health', route => route.abort())
  await page.getByRole('button', { name: 'Run checks' }).click()
  await expect(page.getByText('Unknown')).toBeVisible()
  await page.unroute('**/api/health')
  await page.getByRole('button', { name: 'Run checks' }).click()
  await expect(page.getByRole('status')).toHaveText('All systems operational')
})

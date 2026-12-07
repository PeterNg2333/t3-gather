import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test('farm controls, flowers and dialogs fit phone, landscape and desktop sizes', async ({
  page,
}) => {
  await signInAs(page, 'grace')
  await page.getByRole('button', { name: 'Games', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Farm', exact: true }).click()
  const farm = page.getByRole('region', { name: 'Farm', exact: true })
  await expect(farm.getByRole('group', { name: 'Choose a plot', exact: true })).toBeVisible()
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 360, height: 800 },
    { width: 844, height: 390 },
    { width: 1366, height: 768 },
  ]) {
    await page.setViewportSize(viewport)
    await page.screenshot({ path: `../../output/playwright/farm-responsive-${viewport.width}.png` })
    for (const name of ['Market', 'Barn', 'Menu']) {
      const button = farm.getByRole('button', { name, exact: true })
      await expect(button).toBeVisible()
      await button.click({ trial: true })
      const bounds = await button.boundingBox()
      expect(bounds!.x).toBeGreaterThanOrEqual(0)
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width)
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height)
    }
    await farm.getByRole('button', { name: 'Market', exact: true }).click()
    const market = farm.getByRole('dialog', { name: 'Market', exact: true })
    await market.getByRole('button', { name: 'Daisy', exact: true }).click()
    await expect(market).toContainText('30m')
    const buy = market.getByRole('button', { name: /^Buy ·/ })
    await expect(buy).toBeEnabled()
    await buy.click({ trial: true })
    const bounds = await market.boundingBox()
    expect(bounds!.x).toBeGreaterThanOrEqual(8)
    expect(bounds!.y).toBeGreaterThanOrEqual(8)
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width - 8)
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height - 8)
    await expect
      .poll(() => market.evaluate((element) => element.scrollWidth <= element.clientWidth))
      .toBe(true)
    await page.screenshot({ path: `../../output/playwright/farm-flower-${viewport.width}.png` })
    await market.getByRole('button', { name: 'Close', exact: true }).click()
  }
  const plot = farm.locator('.farm-plot-hit[data-plot="0"]')
  const status = farm.locator('#farm-plot-status-0')
  await plot.click()
  await farm.getByRole('button', { name: 'Daisy', exact: true }).click()
  await farm.getByRole('button', { name: 'Plant', exact: true }).click()
  await expect(status).toHaveAttribute('data-stage', 'seed')
  const now = await page.evaluate(() => Date.now())
  await page.clock.setFixedTime(now + 30 * 60_000 + 1000)
  await expect(status).toHaveAttribute('data-stage', 'mature')
  await page.setViewportSize({ width: 360, height: 800 })
  await page.screenshot({ path: '../../output/playwright/farm-flower-harvest.png' })
  await plot.click()
  await expect(status).toHaveAttribute('data-stage', 'withered')
})

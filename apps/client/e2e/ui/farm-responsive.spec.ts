import { openFarm } from '#e2e/support/farm.ts'
import { signInAs } from '#e2e/support/auth.ts'
import { farmFixture, objects, record } from '#e2e/support/farm-fixture.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { captureVerificationViews } from '#e2e/support/verification.ts'

test('farm controls, flowers and dialogs fit phone, landscape and desktop sizes', async ({
  page,
  request,
}) => {
  await signInAs(page, 'grace')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Grace')
  try {
    await fixture.update((state) => {
      state.coins = 500
      record(state.seeds).daisy = 2
      Object.assign(objects(state.plots)[0], { cropId: null, plantedAt: 0, withered: false })
    })
    const farm = page.getByRole('region', { name: 'Farm', exact: true })
    await expect(farm.getByRole('group', { name: 'Choose a plot', exact: true })).toBeVisible()
    for (const viewport of [
      { width: 320, height: 568 },
      { width: 360, height: 800 },
      { width: 844, height: 390 },
      { width: 1366, height: 768 },
      { width: 1280, height: 720 },
      { width: 900, height: 500 },
    ]) {
      await page.setViewportSize(viewport)
      await page.screenshot({
        path: `../../output/playwright/farm-responsive-${viewport.width}.png`,
      })
      for (const name of ['Market', 'Barn', 'Menu']) {
        const button = farm.getByRole('button', { name, exact: true }).first()
        await expect(button).toBeVisible()
        await button.click({ trial: true })
        const bounds = await button.boundingBox()
        expect(bounds!.x).toBeGreaterThanOrEqual(0)
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width)
        expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height)
      }
      await farm.getByRole('button', { name: 'Market', exact: true }).first().click()
      const market = farm.getByRole('dialog', { name: 'Market', exact: true })
      await market.getByRole('button', { name: 'Daisy', exact: true }).click()
      await expect(market.getByRole('alertdialog')).toHaveAccessibleName('Confirm purchase')
      const buy = market.getByRole('alertdialog').getByRole('button', { name: 'Buy', exact: true })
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
    await expect(status).toHaveAttribute('data-stage', 'seed')
    await fixture.update((state) => {
      const plots = objects(state.plots)
      expect(plots[0].cropId).toBe('daisy')
      plots[0].plantedAt = Date.now() - 31 * 60_000
    })
    await expect(status).toHaveAttribute('data-stage', 'mature')
    await page.setViewportSize({ width: 360, height: 800 })
    await page.screenshot({ path: '../../output/playwright/farm-flower-harvest.png' })
    await plot.click()
    await expect(status).toHaveAttribute('data-stage', 'withered')
    await page.reload()
    await openFarm(page)
    await expect(status).toHaveAttribute('data-stage', 'withered')
    await captureVerificationViews(page, 'farm-responsive')
  } finally {
    await page.close()
    await fixture.restore()
  }
})

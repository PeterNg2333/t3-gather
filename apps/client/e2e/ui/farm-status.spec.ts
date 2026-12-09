import { openFarm } from '#e2e/support/farm.ts'
import { signInAs } from '#e2e/support/auth.ts'
import { farmFixture, objects, record } from '#e2e/ui/farm-fixture.helper.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test('plot details appear on hover or keyboard focus without persistent cards', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 640, height: 480 })
  await signInAs(page, 'erin')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Erin')
  try {
    await fixture.update((state) => {
      state.level = 1
      state.xp = 0
      state.coins = 500
      record(state.seeds).radish = 2
      for (const [index, plot] of objects(state.plots).entries())
        Object.assign(plot, { unlocked: index < 6, cropId: null, plantedAt: 0, withered: false })
    })
    const farm = page.getByRole('region', { name: 'Farm', exact: true })
    const first = farm.locator('#farm-plot-status-0')
    const second = farm.locator('#farm-plot-status-1')
    const locked = farm.locator('#farm-plot-status-6')
    const firstPlot = farm.locator('.farm-plot-hit[data-plot="0"]')
    const secondPlot = farm.locator('.farm-plot-hit[data-plot="1"]')
    await expect(farm.locator('.farm-plot-status')).toHaveCount(7)
    await expect(first).toBeHidden()
    await expect(second).toBeHidden()
    await expect(locked).toBeHidden()
    await firstPlot.hover()
    await expect(first).toBeVisible()
    await expect(first).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    await expect(first).toContainText('Empty')
    await expect(second).toContainText('Empty')
    await expect(locked).toContainText('Locked')
    await farm.getByRole('button', { name: 'Plot 1: Empty', exact: true }).click()
    await farm.getByRole('button', { name: 'White Radish', exact: true }).click()
    await farm.getByRole('button', { name: 'Plant', exact: true }).click()
    await firstPlot.hover()
    await expect(first).toContainText('White Radish')
    await expect(first).toContainText('Planted')
    await expect(first.locator('.farm-plot-status-time')).toHaveText(/^\d+:\d{2}:\d{2}$/)
    await expect(first).toContainText(/Ready in/)
    await expect(second).toContainText('Empty')
    await expect(second.locator('progress')).toHaveCount(0)
    const growth = first.getByRole('progressbar', { name: 'Crop growth', exact: true })
    await expect(growth).toBeVisible()
    const before = await growth.evaluate((element: HTMLProgressElement) => element.value)
    const now = await page.evaluate(() => Date.now())
    await page.clock.setFixedTime(now + 60_000)
    await expect
      .poll(() => growth.evaluate((element: HTMLProgressElement) => element.value))
      .toBeGreaterThan(before)
    for (const viewport of [
      { width: 640, height: 480 },
      { width: 390, height: 700 },
      { width: 960, height: 420 },
    ]) {
      await page.setViewportSize(viewport)
      await firstPlot.hover()
      await expect(first).toBeVisible()
      await expect(second).toBeHidden()
      const bars = await farm.locator('.farm-plot-status').all()
      const plots = await farm
        .getByRole('group', { name: 'Choose a plot', exact: true })
        .getByRole('button')
        .all()
      for (const [index, bar] of bars.entries()) {
        await plots[index]!.hover()
        await expect(bar).toBeVisible()
        const bounds = await bar.boundingBox()
        const plot = await plots[index]!.boundingBox()
        expect(bounds!.x).toBeGreaterThanOrEqual(0)
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width)
        expect(Math.abs(bounds!.x + bounds!.width / 2 - (plot!.x + plot!.width / 2))).toBeLessThan(
          1,
        )
      }
      await page.screenshot({ path: `../../output/playwright/farm-status-${viewport.width}.png` })
    }
    await farm.getByRole('button', { name: 'Menu', exact: true }).click()
    await farm.getByRole('button', { name: '繁體中文', exact: true }).click()
    await page.keyboard.press('Escape')
    await firstPlot.hover()
    const translated = farm.getByRole('group', { name: '田地 1 狀態', exact: true })
    await expect(translated).toContainText('白蘿蔔')
    await expect(translated).toContainText(/還有.*成熟/)
    await page.clock.setFixedTime(now + 6 * 3_600_000)
    await expect(translated).toContainText('成熟了！')
    await expect(translated.getByRole('progressbar')).toHaveJSProperty('value', 1)
    await expect(translated).not.toContainText('還有')
    await expect(second).toContainText('空地')
    await expect(locked).toContainText('未解鎖')
    await page.mouse.move(10, 100)
    await expect(first).toBeHidden()
    await page.keyboard.press('Tab')
    await firstPlot.focus()
    await expect(first).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(secondPlot).toBeFocused()
    await expect(second).toBeVisible()
    await expect(first).toBeHidden()
  } finally {
    await page.close()
    await fixture.restore()
  }
})

test('touch selects a plot before acting and clears details when focus leaves', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 700 },
    hasTouch: true,
    isMobile: true,
  })
  const page = await context.newPage()
  try {
    await signInAs(page, 'frank')
    await openFarm(page)
    const farm = page.getByRole('region', { name: 'Farm', exact: true })
    const first = farm.locator('#farm-plot-status-0')
    const second = farm.locator('#farm-plot-status-1')
    const plot = farm.locator('.farm-plot-hit[data-plot="0"]')
    await expect(first).toBeHidden()
    await plot.tap()
    await expect(first).toBeVisible()
    await expect(farm.getByRole('dialog')).toHaveCount(0)
    await farm.locator('.farm-plot-hit[data-plot="1"]').tap()
    await expect(first).toBeHidden()
    await expect(second).toBeVisible()
    await plot.tap()
    await plot.tap()
    await expect(farm.getByRole('dialog', { name: 'Choose a seed' })).toBeVisible()
    await expect(first).toBeHidden()
    await farm.getByRole('button', { name: 'Close', exact: true }).tap()
    await farm.getByRole('button', { name: 'Menu', exact: true }).tap()
    await expect(first).toBeHidden()
    await expect(second).toBeHidden()
  } finally {
    await context.close()
  }
})

import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test('every farm plot shows its own status, growth and remaining time', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 480 })
  await signInAs(page, 'erin')
  await page.getByRole('button', { name: 'Games', exact: true }).click()
  await page.getByRole('menuitem', { name: 'QQ Farm', exact: true }).click()
  const farm = page.getByRole('region', { name: 'QQ Farm', exact: true })
  const first = farm.getByRole('group', { name: 'Plot 1 status', exact: true })
  const second = farm.getByRole('group', { name: 'Plot 2 status', exact: true })
  const locked = farm.getByRole('group', { name: 'Plot 7 status', exact: true })
  await expect(farm.locator('.farm-plot-status')).toHaveCount(7)
  await expect(first).toContainText('Empty')
  await expect(second).toContainText('Empty')
  await expect(locked).toContainText('Locked')
  await farm.getByRole('button', { name: 'Plot 1: Empty', exact: true }).click()
  await farm.getByRole('button', { name: 'White Radish', exact: true }).click()
  await farm.getByRole('button', { name: 'Plant', exact: true }).click()
  await expect(first).toContainText('White Radish')
  await expect(first).toContainText('Planted')
  await expect(first.locator('.farm-plot-status-time')).toHaveText(/^\d+:\d{2}:\d{2}$/)
  await expect(first).toContainText(/Ready in/)
  await expect(second).toContainText('Empty')
  await expect(second.getByRole('progressbar')).toHaveCount(0)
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
    await expect(first).toBeVisible()
    await expect(second).toBeVisible()
    const bars = await farm.locator('.farm-plot-status').all()
    const plots = await farm
      .getByRole('group', { name: 'Choose a plot', exact: true })
      .getByRole('button')
      .all()
    for (const [index, bar] of bars.entries()) {
      const bounds = await bar.boundingBox()
      const plot = await plots[index]!.boundingBox()
      expect(bounds!.x).toBeGreaterThanOrEqual(0)
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width)
      expect(Math.abs(bounds!.x + bounds!.width / 2 - (plot!.x + plot!.width / 2))).toBeLessThan(1)
    }
    await page.screenshot({ path: `../../output/playwright/farm-status-${viewport.width}.png` })
  }
  await farm.getByRole('button', { name: 'Menu', exact: true }).click()
  await farm.getByRole('button', { name: '繁體中文', exact: true }).click()
  await page.keyboard.press('Escape')
  const translated = farm.getByRole('group', { name: '田地 1 狀態', exact: true })
  await expect(translated).toContainText('白蘿蔔')
  await expect(translated).toContainText(/還有.*成熟/)
  await page.clock.setFixedTime(now + 6 * 3_600_000)
  await expect(translated).toContainText('成熟了！')
  await expect(translated.getByRole('progressbar')).toHaveJSProperty('value', 1)
  await expect(translated).not.toContainText('還有')
  await expect(farm.getByRole('group', { name: '田地 2 狀態', exact: true })).toContainText('空地')
  await expect(farm.getByRole('group', { name: '田地 7 狀態', exact: true })).toContainText(
    '未解鎖',
  )
})

import { signInAs } from '#e2e/support/auth.ts'
import { openFarm } from '#e2e/support/farm.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test('compact Farm dialogs keep the welcome action and tools within reach before scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 320 })
  await signInAs(page, 'grace')
  await openFarm(page, { readSummary: false })
  const farm = page.getByRole('region', { name: 'Farm', exact: true })
  const welcome = farm.getByRole('dialog', { name: 'While you were away' })
  const start = welcome.getByRole('button', { name: 'Start farming' })
  await expect(start).toBeInViewport({ ratio: 1 })
  await expect(welcome.getByRole('button', { name: 'Close', exact: true })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(start).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(welcome).toBeHidden()
  const launcher = farm.getByRole('button', { name: 'Toolbox', exact: true })
  await launcher.click()
  const panel = farm.getByRole('dialog', { name: 'Tools', exact: true })
  const close = panel.getByRole('button', { name: 'Close', exact: true })
  const market = panel.getByRole('button', { name: 'Market', exact: true })
  const water = panel.getByRole('button', { name: 'Water', exact: true })
  for (const size of [
    { width: 390, height: 320 },
    { width: 320, height: 568 },
  ]) {
    await page.setViewportSize(size)
    await expect(close).toBeInViewport({ ratio: 1 })
    await expect(market).toBeInViewport({ ratio: 1 })
    await expect(water).toBeInViewport({ ratio: 0.98 })
    const content = panel.locator('.farm-modal-body')
    await expect
      .poll(() => content.evaluate((node) => node.clientHeight))
      .toBeGreaterThan(size.height / 2)
    expect(await content.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(launcher).toBeFocused()
  await launcher.click()
  await expect(close).toBeFocused()
  await page.mouse.click(3, 3)
  await expect(panel).toBeHidden()
  await expect(launcher).toBeFocused()
})

test('farm uses a shared fixed canvas, hides chat, and keeps readable dialogs in compact preview', async ({
  page,
}) => {
  await page.setViewportSize({ width: 640, height: 480 })
  await signInAs(page, 'dave')
  await openFarm(page)
  const game = page.getByRole('region', { name: 'Farm', exact: true })
  await expect(game.getByRole('group', { name: 'Choose a plot' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Gather bar', exact: true })).toBeHidden()
  await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeHidden()
  const scene = game.locator('.farm-scene-canvas')
  const hud = game.locator('.farm-canvas')
  for (const viewport of [
    { width: 640, height: 480 },
    { width: 1280, height: 800 },
    { width: 1280, height: 720 },
    { width: 900, height: 500 },
    { width: 390, height: 700 },
  ]) {
    await page.setViewportSize(viewport)
    const pixels = scene.locator('canvas')
    await expect(pixels).toHaveAttribute('width', '1280')
    await expect(pixels).toHaveAttribute('height', '720')
    await expect
      .poll(async () => {
        const a = await pixels.boundingBox()
        const b = await hud.boundingBox()
        return (
          Math.abs(a!.width - b!.width) +
          Math.abs(a!.height - b!.height) +
          Math.abs(a!.x - b!.x) +
          Math.abs(a!.y - b!.y)
        )
      })
      .toBeLessThan(1)
    const bounds = await hud.boundingBox()
    expect(bounds!.width / bounds!.height).toBeCloseTo(16 / 9, 3)
    const wallet = await game.locator('.farm-wallet').boundingBox()
    const barn = await game.locator('.farm-barn-building').boundingBox()
    expect(wallet!.x + wallet!.width).toBeLessThan(barn!.x)
  }
  await game.getByRole('button', { name: 'Market', exact: true }).first().click()
  const market = game.getByRole('dialog', { name: 'Market', exact: true })
  await expect(market).toBeVisible()
  const bounds = await market.boundingBox()
  expect(bounds!.x).toBeGreaterThanOrEqual(8)
  expect(bounds!.y).toBeGreaterThanOrEqual(8)
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(382)
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(692)
  await market.getByRole('button', { name: 'Close', exact: true }).click()
  await game.getByRole('button', { name: 'Menu', exact: true }).click()
  await game.getByRole('button', { name: '繁體中文', exact: true }).click()
  await expect(game.getByRole('dialog', { name: '農場選單', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await game.getByRole('button', { name: 'Exit game', exact: true }).click()
  await openFarm(page)
  await expect(game.getByRole('button', { name: '選單', exact: true })).toBeVisible()
  await expect(game.getByRole('group', { name: '選擇田地' })).toBeVisible()
})

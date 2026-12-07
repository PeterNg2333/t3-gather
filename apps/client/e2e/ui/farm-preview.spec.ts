import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test('farm dialogs fit a small preview and the chosen language survives reopening', async ({
  page,
}) => {
  await page.setViewportSize({ width: 640, height: 480 })
  await signInAs(page, 'dave')
  const openFarm = async () => {
    await page.getByRole('button', { name: 'Gather menu', exact: true }).click()
    await page.getByRole('button', { name: 'Games', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Farm', exact: true }).click()
  }
  await openFarm()
  const game = page.getByRole('region', { name: 'Farm', exact: true })
  await expect(game.getByRole('group', { name: 'Choose a plot' })).toBeVisible()
  const progress = game.getByRole('progressbar', { name: 'Level progress' })
  await expect(game.locator('.farm-xp-value')).toHaveText(
    `${Number(await progress.getAttribute('value')).toLocaleString()} / ${Number(await progress.getAttribute('max')).toLocaleString()} XP`,
  )
  await expect(game.locator('.farm-profile-card')).toHaveCSS(
    'background-color',
    'rgba(55, 60, 65, 0.76)',
  )
  const gather = page.getByRole('button', { name: 'Gather menu', exact: true })
  await expect(gather).toHaveAttribute('aria-expanded', 'false')
  await gather.click()
  const dock = page.getByRole('navigation', { name: 'Dock', exact: true })
  await expect(dock).toBeVisible()
  const dockBounds = await dock.boundingBox()
  const gatherBounds = await gather.boundingBox()
  expect(dockBounds!.y + dockBounds!.height).toBeLessThanOrEqual(gatherBounds!.y)
  await dock.getByRole('button', { name: 'People', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'People', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Close People', exact: true }).click()
  await expect(gather).toHaveAttribute('aria-expanded', 'false')
  await game.getByRole('button', { name: 'Market', exact: true }).click()
  const market = game.getByRole('dialog', { name: 'Market', exact: true })
  await expect(market).toBeVisible()
  const bounds = await market.boundingBox()
  expect(bounds!.x).toBeGreaterThanOrEqual(8)
  expect(bounds!.y).toBeGreaterThanOrEqual(8)
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(632)
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(472)
  await market.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(market).toHaveCount(0)
  await page.screenshot({ path: '../../output/playwright/farm-small-preview.png' })
  await game.getByRole('button', { name: 'Menu', exact: true }).click()
  await game.getByRole('button', { name: '繁體中文', exact: true }).click()
  await expect(game.getByRole('dialog', { name: '農場選單', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(game.getByRole('dialog')).toHaveCount(0)
  await game.getByRole('button', { name: 'Exit game', exact: true }).click()
  await openFarm()
  await expect(game.getByRole('button', { name: '選單', exact: true })).toBeVisible()
  await expect(game.getByRole('group', { name: '選擇田地' })).toBeVisible()
})

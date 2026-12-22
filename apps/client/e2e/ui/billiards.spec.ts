import type { Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

const openBilliards = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Games', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Billiards', exact: true }).click()
  return page.locator('section.billiards')
}

test('a player breaks the rack with the aiming guide and the table fits a compact viewport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await signInAs(page, 'alice')
  const game = await openBilliards(page)
  await expect(game.locator('canvas.billiards-table')).toBeVisible()
  await expect(game.getByRole('status')).toHaveText('Break! Aim at the rack and shoot.')

  await game.getByRole('button', { name: 'L3', exact: true }).click()
  await expect(game.getByRole('button', { name: 'L3', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  const shoot = game.getByRole('button', { name: 'Shoot', exact: true })
  await expect(shoot).toBeInViewport()
  await expect(game.locator('canvas.billiards-table')).toBeInViewport({ ratio: 0.95 })
  await shoot.click()
  await expect(shoot).toBeDisabled()
  await expect(game.getByText('Balls rolling…')).toBeVisible()
  await expect(game.getByText(/^Shots 1 · Balls left \d+$/)).toBeVisible({ timeout: 45_000 })
  await expect(game.getByText('Balls rolling…')).toBeHidden()
  await expect(game.getByRole('status')).not.toHaveText('Break! Aim at the rack and shoot.')

  await game.getByRole('button', { name: '2 players', exact: true }).click()
  await expect(game.getByRole('status')).toHaveText('Break! Aim at the rack and shoot.')
  await expect(game.getByText('Open table')).toHaveCount(2)

  const jump = game.getByRole('button', { name: 'Jump', exact: true })
  await jump.click()
  await expect(jump).toHaveAttribute('aria-pressed', 'true')
  await expect(game.getByText(/^Jump \d+ cm · clears a ball$/)).toBeVisible()
  const controls = game.locator('.billiards-controls')
  expect(await controls.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0)

  for (const size of [
    { width: 640, height: 480 },
    { width: 390, height: 320 },
  ]) {
    await page.setViewportSize(size)
    const overflowX = await game.evaluate((element) => element.scrollWidth - element.clientWidth)
    expect(overflowX).toBeLessThanOrEqual(0)
  }
})

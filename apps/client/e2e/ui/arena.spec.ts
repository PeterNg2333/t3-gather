import type { Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { enterArena, officeFloor, walkLobbyTo } from '#e2e/support/lobby.ts'

const openArenaSettings = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Arena', exact: true }).click()
}

test('two players choose HP, duel, respawn and stay protected across arena boundaries', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000)
  const remoteContext = await browser.newContext()
  const bob = await remoteContext.newPage()
  try {
    await signInAs(page, 'alice')
    await signInAs(bob, 'bob')
    for (const [player, hp] of [
      [page, 30],
      [bob, 20],
    ] as const) {
      await expect(officeFloor(player)).toHaveAttribute('data-player-x', /\d/)
      await openArenaSettings(player)
      await player.getByRole('spinbutton', { name: 'Maximum HP', exact: true }).fill(String(hp))
      await player.getByRole('spinbutton', { name: 'Maximum HP', exact: true }).press('Tab')
      await expect(officeFloor(player)).toHaveAttribute('data-max-hp', String(hp))
      await player.getByRole('button', { name: 'Close Arena', exact: true }).click()
      await enterArena(player)
    }
    await walkLobbyTo(page, 'y', 31)
    await walkLobbyTo(page, 'y', 30)
    await expect(officeFloor(page)).toHaveAttribute('data-player-x', '23.00')
    await expect(officeFloor(bob)).toHaveAttribute('data-player-y', '27.00')
    await expect(officeFloor(page)).toHaveAttribute('data-arena', 'true')
    await expect(officeFloor(bob)).toHaveAttribute('data-arena', 'true')
    await expect(page.getByLabel('Arena players')).toContainText('Bob: 20/20 HP')
    await expect(bob.getByLabel('Arena players')).toContainText('Alice: 30/30 HP')
    await openArenaSettings(bob)
    await expect(bob.getByRole('spinbutton', { name: 'Maximum HP', exact: true })).toBeDisabled()
    await bob.getByRole('button', { name: 'Close Arena', exact: true }).click()
    await officeFloor(page).locator('canvas').focus()
    await page.keyboard.press('1')
    await page.keyboard.press('Space')
    await expect(officeFloor(bob)).toHaveAttribute('data-hp', '10')
    await expect(page.getByLabel('Arena players')).toContainText('Bob: 10/20 HP')
    await page.waitForTimeout(400)
    await page.keyboard.press('Space')
    await expect(officeFloor(bob)).toHaveAttribute('data-hp', '0')
    await expect(page.getByLabel('Arena players')).toContainText('Bob: 0/20 HP')
    const knockedOutAt = Date.now()
    await officeFloor(bob).locator('canvas').focus()
    await bob.keyboard.press('1')
    await bob.keyboard.press('Space')
    await page.waitForTimeout(600)
    await expect(officeFloor(page)).toHaveAttribute('data-hp', '30')
    await expect(officeFloor(bob)).toHaveAttribute('data-hp', '20', { timeout: 6000 })
    expect(Date.now() - knockedOutAt).toBeGreaterThanOrEqual(2000)
    await expect(page.getByLabel('Arena players')).toContainText('Bob: 20/20 HP')
    await walkLobbyTo(bob, 'y', 26)
    await expect(officeFloor(bob)).toHaveAttribute('data-arena', 'false')
    await expect(page.getByLabel('Arena players')).not.toContainText('Bob:')
    const before = await officeFloor(bob).getAttribute('data-hit-count')
    await officeFloor(page).locator('canvas').focus()
    await page.keyboard.press('Space')
    await page.waitForTimeout(1200)
    await expect(officeFloor(bob)).toHaveAttribute('data-hp', '20')
    await expect(officeFloor(bob)).toHaveAttribute('data-hit-count', before!)
    await walkLobbyTo(bob, 'y', 25)
    await walkLobbyTo(bob, 'y', 26)
    await bob.keyboard.press('1')
    await bob.keyboard.press('Space')
    await page.waitForTimeout(1200)
    await expect(officeFloor(page)).toHaveAttribute('data-hp', '30')
  } finally {
    await remoteContext.close()
  }
})

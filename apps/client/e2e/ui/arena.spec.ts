import type { Page, TestInfo } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { enterArena, officeFloor, walkLobbyTo } from '#e2e/support/lobby.ts'

const shootFireUntil = async (attacker: Page, target: Page, hp: number) => {
  const floor = officeFloor(target)
  for (let left = Number(await floor.getAttribute('data-hp')) - 10; left >= hp; left -= 10) {
    await officeFloor(attacker).locator('canvas').focus()
    await attacker.keyboard.press('1')
    await attacker.keyboard.press('Space')
    await expect(floor).toHaveAttribute('data-hp', String(left))
    await attacker.waitForTimeout(150)
  }
}

const watchKnockout = async (page: Page, view: 'attacker' | 'victim', info: TestInfo) => {
  const players = page.getByLabel('Arena players')
  const waitFor = (text: string) =>
    expect.poll(() => players.textContent(), { intervals: [60, 100] }).toContain(text)
  await waitFor('Bob: 0/100 HP · KO · 3s')
  await Promise.all([
    waitFor('Bob: 0/100 HP · KO · 2s'),
    page.screenshot({ path: info.outputPath(`arena-fall-${view}.png`) }),
  ])
  await page.screenshot({ path: info.outputPath(`arena-down-${view}.png`) })
  await waitFor('Bob: 0/100 HP · KO · 1s')
  await waitFor('Bob: 100/100 HP · Revived')
  await page.waitForTimeout(270)
  await page.screenshot({ path: info.outputPath(`arena-revive-${view}.png`) })
  await expect(players).not.toContainText('Revived')
}

const tryMovingWhileDown = async (bob: Page, knockedOutAt: number) => {
  const floor = officeFloor(bob)
  await expect(floor).toHaveAttribute('data-hp', '0')
  await expect(floor).toHaveAttribute('data-frozen', 'false')
  await expect(bob.getByLabel('Office status')).toContainText('Knocked out')
  await expect(bob.getByRole('button', { name: 'Move', exact: true })).toBeDisabled()
  await expect(bob.getByRole('button', { name: 'Shortcuts', exact: true })).toHaveAttribute(
    'aria-expanded',
    'false',
  )
  await floor.locator('canvas').focus()
  await bob.keyboard.press('1')
  await bob.keyboard.press('Space')
  await bob.keyboard.press('ArrowDown', { delay: 600 })
  await expect(floor).toHaveAttribute('data-player-y', '27.00')
  await expect(floor).toHaveAttribute('data-hp', '0')
  await expect(floor).toHaveAttribute('data-hp', '100', { timeout: 6000 })
  expect(Date.now() - knockedOutAt).toBeGreaterThanOrEqual(2000)
}

test('two players duel with default HP, respawn and stay protected across arena boundaries', async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(120_000)
  const remoteContext = await browser.newContext()
  const bob = await remoteContext.newPage()
  try {
    await signInAs(page, 'alice')
    await signInAs(bob, 'bob')
    for (const player of [page, bob]) {
      await expect(officeFloor(player)).toHaveAttribute('data-player-x', /\d/)
      await expect(officeFloor(player)).toHaveAttribute('data-max-hp', '100')
      await enterArena(player)
    }
    await walkLobbyTo(page, 'y', 31)
    await walkLobbyTo(page, 'y', 30)
    await expect(officeFloor(page)).toHaveAttribute('data-player-x', '23.00')
    await expect(officeFloor(bob)).toHaveAttribute('data-player-y', '27.00')
    await expect(officeFloor(page)).toHaveAttribute('data-arena', 'true')
    await expect(officeFloor(bob)).toHaveAttribute('data-arena', 'true')
    await expect(page.getByLabel('Arena players')).toContainText('Bob: 100/100 HP')
    await expect(bob.getByLabel('Arena players')).toContainText('Alice: 100/100 HP')
    await shootFireUntil(page, bob, 10)
    await expect(page.getByLabel('Arena players')).toContainText('Bob: 10/100 HP')
    const badge = bob.getByRole('region', { name: 'Stripe integration easter egg' })
    await expect(badge).toBeVisible()
    await bob.setViewportSize({ width: 390, height: 320 })
    await expect(badge).toBeHidden()
    await expect(bob.getByLabel('Office status')).not.toBeInViewport()
    const shortcuts = bob.getByRole('button', { name: 'Shortcuts', exact: true })
    await shortcuts.click()
    await expect(shortcuts).toHaveAttribute('aria-expanded', 'true')
    await officeFloor(page).locator('canvas').focus()
    await page.waitForTimeout(400)
    await page.keyboard.press('3')
    await page.keyboard.press('Space')
    await expect(officeFloor(bob)).toHaveAttribute('data-hp', '0')
    const knockedOutAt = Date.now()
    await Promise.all([
      watchKnockout(page, 'attacker', testInfo),
      watchKnockout(bob, 'victim', testInfo),
      tryMovingWhileDown(bob, knockedOutAt),
    ])
    await expect(officeFloor(page)).toHaveAttribute('data-hp', '100')
    await expect(bob.getByRole('button', { name: 'Move', exact: true })).toBeEnabled()
    await expect(shortcuts).toBeEnabled()
    await expect(page.getByLabel('Arena players')).toContainText('Bob: 100/100 HP')
    await walkLobbyTo(bob, 'y', 26)
    await expect(officeFloor(bob)).toHaveAttribute('data-arena', 'false')
    await expect(badge).toBeVisible()
    await expect(bob.getByLabel('Office status')).toBeInViewport({ ratio: 0.98 })
    await expect(page.getByLabel('Arena players')).not.toContainText('Bob:')
    const before = await officeFloor(bob).getAttribute('data-hit-count')
    await officeFloor(page).locator('canvas').focus()
    await page.keyboard.press('1')
    await page.keyboard.press('Space')
    await page.waitForTimeout(1200)
    await expect(officeFloor(bob)).toHaveAttribute('data-hp', '100')
    await expect(officeFloor(bob)).toHaveAttribute('data-hit-count', before!)
    await walkLobbyTo(bob, 'y', 25)
    await walkLobbyTo(bob, 'y', 26)
    await bob.keyboard.press('1')
    await bob.keyboard.press('Space')
    await page.waitForTimeout(1200)
    await expect(officeFloor(page)).toHaveAttribute('data-hp', '100')
  } finally {
    await remoteContext.close()
  }
})

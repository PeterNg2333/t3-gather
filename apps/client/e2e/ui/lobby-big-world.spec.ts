import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { officeFloor, lobbyPosition, walkLobbyTo } from '#e2e/support/lobby.ts'

test('Office 777, dry wooden bridge, and walkable river wet effect work in the 64x48 lobby', async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.addInitScript(() => {
    window.localStorage.setItem('t3-gather:skin', 'default')
  })
  await signInAs(page, 'carol')
  const floor = officeFloor(page)
  await expect(floor).toHaveAttribute('data-scene-ready', 'true')
  await expect(floor).toHaveAttribute('data-wet', 'false')

  await walkLobbyTo(page, 'x', 22)
  await walkLobbyTo(page, 'y', 9)
  await page.screenshot({ path: testInfo.outputPath('office-777-interior.png') })

  await walkLobbyTo(page, 'y', 17)
  await page.screenshot({ path: testInfo.outputPath('grand-plaza-sunlit.png') })

  await walkLobbyTo(page, 'x', 35)
  await expect(floor).toHaveAttribute('data-wet', 'false')

  await walkLobbyTo(page, 'x', 33)
  await walkLobbyTo(page, 'y', 22)
  await expect(floor).toHaveAttribute('data-wet', 'true')
  await page.screenshot({ path: testInfo.outputPath('creek-wading-wet.png') })

  await walkLobbyTo(page, 'x', 36)
  await expect(floor).toHaveAttribute('data-wet', 'true')
  await expect(floor).toHaveAttribute('data-wet', 'false', { timeout: 6000 })

  await walkLobbyTo(page, 'y', 26)
  await walkLobbyTo(page, 'x', 38)
  await page.screenshot({ path: testInfo.outputPath('meadow-picnic-ambient.png') })

  await walkLobbyTo(page, 'x', 36)
  await walkLobbyTo(page, 'y', 19)
  await walkLobbyTo(page, 'x', 48)
  await walkLobbyTo(page, 'x', 61)
  await page.keyboard.press('ArrowRight', { delay: 400 })
  await expect(floor).toHaveAttribute('data-player-x', '61.00')
  await page.screenshot({ path: testInfo.outputPath('east-pier.png') })
})

test('clicking the end of a direction board takes the player to the advertised games', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await signInAs(page, 'carol')
  const floor = officeFloor(page)
  await expect(floor).toHaveAttribute('data-scene-ready', 'true')
  const x = await lobbyPosition(page, 'x')
  const y = await lobbyPosition(page, 'y')
  await page.screenshot({ path: testInfo.outputPath('office-signs.png') })
  await floor
    .locator('canvas')
    .click({ position: { x: 640 + (17 - x) * 48 + 34, y: 360 + (16 - y - 1.1) * 48 } })
  await expect(floor).toHaveAttribute('data-player-x', '9.00')
  await expect(floor).toHaveAttribute('data-player-y', '18.00')
  await page.screenshot({ path: testInfo.outputPath('office-games-street.png') })
})

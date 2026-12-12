import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { officeFloor, walkLobbyTo } from '#e2e/support/lobby.ts'

test('Office 777, dry wooden bridge, and walkable river wet effect work in the 64x48 lobby', async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1280, height: 720 })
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

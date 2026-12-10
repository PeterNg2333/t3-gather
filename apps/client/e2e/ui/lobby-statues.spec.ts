import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { lobbyPosition, officeFloor, walkLobbyTo } from '#e2e/support/lobby.ts'

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 320 },
]) {
  test(`statues preserve the main corridor and remain solid after reload at ${viewport.width}x${viewport.height}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport)
    await signInAs(page, 'carol')
    const floor = officeFloor(page)
    await expect(floor.locator('canvas')).toBeVisible()
    await expect(floor).toHaveAttribute('data-scene-ready', 'true')
    await walkLobbyTo(page, 'y', 8)
    await walkLobbyTo(page, 'x', 20)
    await walkLobbyTo(page, 'y', 16)
    await walkLobbyTo(page, 'x', 18)
    await page.keyboard.press('ArrowUp', { delay: 350 })
    await expect.poll(() => lobbyPosition(page, 'y')).toBe(16)
    await walkLobbyTo(page, 'x', 17)
    await walkLobbyTo(page, 'y', 14)
    await page.evaluate(async () => {
      for (let frame = 0; frame < 60; frame += 1)
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    })
    await page.screenshot({ path: testInfo.outputPath('contributor-statues.png') })
    await page.reload()
    await expect(floor.locator('canvas')).toBeVisible()
    await expect(floor).toHaveAttribute('data-scene-ready', 'true')
    await walkLobbyTo(page, 'y', 8)
    await walkLobbyTo(page, 'x', 20)
    await walkLobbyTo(page, 'y', 16)
    await walkLobbyTo(page, 'x', 18)
    await page.keyboard.press('ArrowUp', { delay: 350 })
    await expect.poll(() => lobbyPosition(page, 'y')).toBe(16)
  })
}

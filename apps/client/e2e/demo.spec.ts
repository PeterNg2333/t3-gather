import { expect, test } from '@playwright/test'

test('demo lobby, theme switch, focus guard, portal mini-game, and toast', async ({ page }) => {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text())
    }
  })

  await page.goto('/')

  const lobbyStage = page.getByTestId('lobby-stage')
  await expect(lobbyStage).toHaveAttribute('data-lobby-ready', 'true')
  await expect(lobbyStage.locator('canvas')).toHaveCount(1)
  await expect(page.getByTestId('status-panel')).toContainText('2 skins')
  await expect(page.getByTestId('active-skin')).toHaveText('default')

  const focusInput = page.getByLabel('Focus test input')
  await focusInput.click()
  await page.keyboard.type('t')
  await expect(page.getByTestId('active-skin')).toHaveText('default')
  await focusInput.blur()

  await page.keyboard.press('t')
  await expect(page.getByTestId('active-skin')).toHaveText('dev-night')
  await expect(page.getByTestId('last-event')).toHaveText('skin:changed dev-night')

  await page.reload()
  await expect(lobbyStage).toHaveAttribute('data-lobby-ready', 'true')
  await expect(lobbyStage.locator('canvas')).toHaveCount(1)
  await expect(page.getByTestId('active-skin')).toHaveText('dev-night')

  await page.keyboard.press('t')
  await expect(page.getByTestId('active-skin')).toHaveText('default')

  await lobbyStage.locator('canvas').click()
  await page.keyboard.down('ArrowDown')
  await page.waitForTimeout(240)
  await page.keyboard.up('ArrowDown')

  await page.keyboard.down('ArrowRight')
  await expect(page.getByTestId('minigame-overlay')).toBeVisible({ timeout: 5000 })
  await page.keyboard.up('ArrowRight')

  await expect(page.getByTestId('last-event')).toHaveText('portal:enter gomoku')
  const overlay = page.getByTestId('minigame-overlay')
  await expect(overlay.locator('canvas')).toHaveCount(1)

  const starTag = overlay.locator('.demo-star-tag')
  await expect(starTag).toHaveText('Catch me!')

  for (let hit = 0; hit < 5; hit += 1) {
    await page.evaluate('new Promise((resolve) => requestAnimationFrame(() => resolve()))')
    const box = await starTag.boundingBox()
    expect(box).not.toBeNull()
    if (box) {
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 + 34)
    }
    await expect(starTag).toHaveText(`Star #${hit + 2}`)
  }

  await expect(page.getByTestId('last-toast')).toContainText(
    '"5 stars!" (success, from demo-stars)',
  )

  await page.keyboard.press('Escape')
  await expect(overlay).toBeHidden()
  await expect(lobbyStage.locator('canvas')).toHaveCount(1)

  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

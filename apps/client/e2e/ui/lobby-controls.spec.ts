import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test('floor clicks walk by default and throwing requires an explicit selection', async ({
  page,
}) => {
  await page.setViewportSize({ width: 640, height: 480 })
  await signInAs(page, 'alice')
  const floor = page.getByLabel('Office floor', { exact: true })
  await expect(floor).toHaveAttribute('data-mode', 'move')
  const before = await floor.getAttribute('data-player-x')
  const canvas = floor.locator('canvas')
  const bounds = await canvas.boundingBox()
  await canvas.click({ position: { x: bounds!.width / 2 + 96, y: bounds!.height / 2 } })
  await expect(floor).toHaveAttribute('data-route-target', /\d+,\d+/)
  await expect(floor).not.toHaveAttribute('data-player-x', before!)
  await expect(floor).toHaveAttribute('data-route-target', '')
  await expect(page.getByRole('button', { name: 'Move', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('button', { name: '1 fire', exact: true }).click()
  await expect(floor).toHaveAttribute('data-mode', 'fire')
  const stopped = await floor.getAttribute('data-player-x')
  await canvas.click({ position: { x: bounds!.width / 2 + 96, y: bounds!.height / 2 } })
  await expect(floor).toHaveAttribute('data-route-target', '')
  await expect(floor).toHaveAttribute('data-player-x', stopped!)
  await page.keyboard.press('Escape')
  await expect(floor).toHaveAttribute('data-mode', 'move')
  await page.screenshot({ path: '../../output/playwright/office-small-preview.png' })
})

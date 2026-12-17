import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { walkLobbyTo } from '#e2e/support/lobby.ts'

test('floor clicks walk by default and throwing requires an explicit selection', async ({
  page,
}) => {
  await page.setViewportSize({ width: 640, height: 480 })
  await signInAs(page, 'alice')
  const floor = page.getByLabel('Office floor', { exact: true })
  await expect(floor).toHaveAttribute('data-mode', 'move')
  await walkLobbyTo(page, 'y', 15)
  await walkLobbyTo(page, 'x', 22)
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
  await page.getByRole('button', { name: 'Shortcuts', exact: true }).click()
  await page.getByRole('button', { name: '1 fire', exact: true }).click()
  await expect(floor).toHaveAttribute('data-mode', 'fire')
  await page.keyboard.press('Space')
  await expect(page.getByRole('group', { name: 'Choose projectile' })).toHaveCount(0)
  await expect(floor).toHaveAttribute('data-mode', 'fire')
  const stopped = await floor.getAttribute('data-player-x')
  await canvas.click({ position: { x: bounds!.width / 2 + 96, y: bounds!.height / 2 } })
  await expect(floor).toHaveAttribute('data-route-target', '')
  await expect(floor).toHaveAttribute('data-player-x', stopped!)
  await page.keyboard.press('Escape')
  await expect(floor).toHaveAttribute('data-mode', 'move')
  await page.screenshot({ path: '../../output/playwright/office-small-preview.png' })
})

test('Office toolbar opens the profile, keeps Ride separate and cycles only the three shortcuts', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await signInAs(page, 'bob')
  const floor = page.getByLabel('Office floor', { exact: true })
  await expect(floor).toHaveAttribute('data-scene-ready', 'true')
  const bar = page.getByRole('region', { name: 'Office controls' })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const landscape = page.getByRole('region', { name: 'Gather landscape' })
  const capture = (name: string) =>
    landscape.screenshot({ path: '../../output/playwright/office-' + name + '.png' })
  const row = page.getByRole('group', { name: 'Choose projectile' })
  await expect(bar).not.toContainText('WASD')
  await expect(row).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Saved effects' })).toHaveCount(0)
  await capture('bar')
  await button('Open my profile').click()
  await expect(page.getByRole('dialog', { name: 'Profile' })).toBeVisible()
  await button('Close Profile').click()
  await button('Ride horse').click()
  await expect(button('Dismount horse')).toHaveAttribute('aria-pressed', 'true')
  await capture('ride')
  await button('Dismount horse').click()
  await button('Shortcuts').click()
  await expect(row.getByRole('button')).toHaveCount(5)
  await expect(button('1 fire')).toHaveAttribute('aria-pressed', 'true')
  await button('Previous').click()
  await expect(floor).toHaveAttribute('data-mode', 'snow')
  await button('Next').click()
  await expect(floor).toHaveAttribute('data-mode', 'fire')
  await page.keyboard.press('ArrowRight')
  await expect(button('2 water')).toHaveAttribute('aria-pressed', 'true')
  await capture('chooser')
  await page.keyboard.press('Escape')
  await expect(row).toHaveCount(0)
  await expect(button('Shortcuts')).toBeFocused()
  await expect(floor).toHaveAttribute('data-mode', 'water')
  await page.keyboard.press('Escape')
  await expect(floor).toHaveAttribute('data-mode', 'move')
  const canvas = floor.locator('canvas')
  await canvas.hover({ position: { x: 32, y: 100 } })
  await page.mouse.wheel(0, 120)
  await expect(floor).toHaveAttribute('data-mode', 'snow')
  await expect(row).toBeVisible()
  await expect(row).toHaveCount(0)
  await button('Shortcuts').click()
  await page.mouse.wheel(-120, 0)
  await expect(floor).toHaveAttribute('data-mode', 'water')
  await page.keyboard.press('1')
  await expect(floor).toHaveAttribute('data-mode', 'fire')
  await expect(row).toHaveCount(0)
  await button('Effect shortcuts').click()
  await expect(button('7 Empty effect slot')).toBeVisible()
  await capture('effects')
  await button('7 Empty effect slot').click()
  await expect(page.getByText('Slot 7 is empty.')).toBeVisible()
  await expect(floor).toHaveAttribute('data-mode', 'fire')
})

test('wheel selection ignores chat and stays off after reload', async ({ page }) => {
  await signInAs(page, 'alice')
  const floor = page.getByLabel('Office floor', { exact: true })
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  const gear = page.getByRole('button', { name: 'Shortcut settings' })
  const wheel = page.getByRole('checkbox', { name: 'Wheel selection' })
  await expect(floor).toHaveAttribute('data-scene-ready', 'true')
  await message.fill('Draft')
  await page.keyboard.press('3')
  await floor.locator('canvas').hover({ position: { x: 35, y: 90 } })
  await page.mouse.wheel(0, 120)
  await expect(message).toHaveValue('Draft3')
  await gear.click()
  await expect(floor).toHaveAttribute('data-mode', 'move')
  await expect(wheel).toBeChecked()
  await wheel.uncheck()
  await expect(wheel).not.toBeChecked()
  await page
    .getByRole('region', { name: 'Gather landscape' })
    .screenshot({ path: '../../output/playwright/office-wheel.png' })
  await page.reload()
  await expect(floor).toHaveAttribute('data-scene-ready', 'true')
  await gear.click()
  await expect(wheel).not.toBeChecked()
  await gear.click()
  await floor.locator('canvas').hover()
  await page.mouse.wheel(0, -120)
  await expect(page.getByRole('group', { name: 'Choose projectile' })).toHaveCount(0)
  await expect(floor).toHaveAttribute('data-mode', 'move')
  await page.keyboard.press('2')
  await expect(floor).toHaveAttribute('data-mode', 'water')
})

test('compact Preview keeps shortcuts usable and reports rejected preference storage', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 320 })
  await page.goto('/?display=preview')
  await signInAs(page, 'alice')
  await page.evaluate(() => {
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'gather:lobby-wheel') throw new DOMException('Storage blocked', 'SecurityError')
      write.call(this, key, value)
    }
  })
  await page.getByRole('button', { name: 'Shortcut settings' }).click()
  const wheel = page.getByRole('checkbox', { name: 'Wheel selection' })
  await wheel.uncheck()
  await expect(page.getByText('Could not save. This session only.')).toBeVisible()
  await expect(wheel).not.toBeChecked()
  await page.getByRole('button', { name: 'Shortcuts', exact: true }).click()
  const floor = page.getByLabel('Office floor', { exact: true })
  const bounds = (await floor.boundingBox())!
  const row = page.getByRole('group', { name: 'Choose projectile' })
  for (const button of await row.getByRole('button').all()) {
    await button.click({ trial: true })
    const box = (await button.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(bounds.x)
    expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width)
    expect(box.y + box.height).toBeLessThanOrEqual(bounds.y + bounds.height)
    const icon = button.locator('img')
    if (await icon.count()) {
      const visible = await icon.evaluate(
        (image) =>
          image.parentElement!.getBoundingClientRect().toJSON() as {
            x: number
            y: number
            width: number
            height: number
          },
      )
      expect(visible.width).toBeGreaterThan(22)
      expect(visible.x + visible.width).toBeLessThanOrEqual(box.x + box.width)
      expect(visible.y + visible.height).toBeLessThanOrEqual(box.y + box.height)
    }
  }
  await page.screenshot({ path: '../../output/playwright/office-compact.png' })
  await page.getByRole('button', { name: '3 snow' }).click()
  await expect(floor).toHaveAttribute('data-mode', 'snow')
})

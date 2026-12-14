import { captureVerificationViews } from '#e2e/support/verification.ts'
import type { Locator } from '@playwright/test'
import { dismissFarmSummary } from '#e2e/support/farm.ts'
import { lobbyPosition, officeFloor, walkLobbyTo } from '#e2e/support/lobby.ts'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

const controlGeometry = (control: Locator) =>
  control.evaluate((element) => {
    const box = element.getBoundingClientRect()
    const viewport = window.visualViewport
    const left = viewport?.offsetLeft ?? 0
    const top = viewport?.offsetTop ?? 0
    const right = left + (viewport?.width ?? window.innerWidth)
    const bottom = top + (viewport?.height ?? window.innerHeight)
    const points = [
      [box.left + 4, box.top + box.height / 2],
      [box.right - 4, box.top + box.height / 2],
      [box.left + box.width / 2, box.top + 4],
      [box.left + box.width / 2, box.bottom - 4],
      [box.left + box.width / 2, box.top + box.height / 2],
    ]
    return {
      insideViewport:
        box.width > 0 &&
        box.height > 0 &&
        box.left >= left &&
        box.top >= top &&
        box.right <= right &&
        box.bottom <= bottom,
      receivesPointer: points.every(([x, y]) =>
        element.contains(document.elementFromPoint(x!, y!)),
      ),
    }
  })

const usableGeometry = { insideViewport: true, receivesPointer: true }

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 900, height: 500 },
  { width: 640, height: 480 },
  { width: 390, height: 320 },
  { width: 539, height: 772 },
  { width: 390, height: 844 },
]) {
  test(`lobby controls remain usable at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await signInAs(page, 'carol')
    await page.setViewportSize(viewport)
    await expect(officeFloor(page)).toHaveAttribute('data-scene-ready', 'true')
    const canvas = page.getByRole('application', { name: 'Office map', exact: true })
    const bar = page.getByRole('region', { name: 'Gather bar', exact: true })
    const landscape = page.getByRole('region', { name: 'Gather landscape', exact: true })
    const expectedWidth = Math.min(viewport.width, (viewport.height * 16) / 9)
    const expectedHeight = (expectedWidth * 9) / 16
    await expect
      .poll(async () => {
        const frame = (await landscape.boundingBox())!
        return Math.abs(frame.width - expectedWidth) + Math.abs(frame.height - expectedHeight)
      })
      .toBeLessThan(1)
    const frame = (await landscape.boundingBox())!
    expect(frame.width / frame.height).toBeCloseTo(16 / 9, 3)
    expect(frame.x).toBeCloseTo((viewport.width - expectedWidth) / 2, 0)
    expect(frame.y).toBeCloseTo((viewport.height - expectedHeight) / 2, 0)
    await expect
      .poll(
        async () => {
          const mapBox = (await canvas.boundingBox())!
          const barBox = (await bar.boundingBox())!
          const bottom = mapBox.y + mapBox.height
          return (
            Math.abs(bottom - (frame.y + frame.height)) <= 1 &&
            barBox.y > mapBox.y &&
            barBox.y + barBox.height < bottom &&
            barBox.x > mapBox.x &&
            barBox.x + barBox.width < mapBox.x + mapBox.width
          )
        },
        { message: 'Chat must float inside the full map with visible map on both sides' },
      )
      .toBe(true)
    await expect
      .poll(() =>
        canvas.evaluate((element) => {
          const box = element.getBoundingClientRect()
          const canvas = element as HTMLCanvasElement
          return {
            viewport: { width: window.innerWidth, height: window.innerHeight },
            canvas: { width: canvas.width, height: canvas.height },
            bounds: { x: box.x, y: box.y, width: box.width, height: box.height },
            scroll: {
              width: document.documentElement.scrollWidth,
              height: document.documentElement.scrollHeight,
            },
          }
        }),
      )
      .toEqual({
        viewport,
        canvas: { width: Math.floor(frame.width), height: Math.floor(frame.height) },
        bounds: frame,
        scroll: viewport,
      })
    const message = page.getByRole('textbox', { name: 'Message', exact: true })
    const send = page.getByRole('button', { name: 'Send message', exact: true })
    const settings = page.getByRole('button', { name: 'Settings', exact: true })
    const history = page.getByRole('complementary', { name: 'Conversation preview' })
    const recipients = page.getByRole('listbox', { name: 'Recipients', exact: true })
    const launcher = page.getByRole('button', { name: 'Play games', exact: true })
    for (const control of [message, send, settings, launcher]) {
      await expect.poll(() => controlGeometry(control)).toEqual(usableGeometry)
    }
    for (const control of await page
      .getByRole('region', { name: 'Office controls' })
      .getByRole('button')
      .all()) {
      await expect.poll(() => controlGeometry(control)).toEqual(usableGeometry)
    }
    await page.getByRole('button', { name: 'Ride horse', exact: true }).click()
    const dismount = page.getByRole('button', { name: 'Dismount horse', exact: true })
    await expect.poll(() => controlGeometry(dismount)).toEqual(usableGeometry)
    await dismount.click()
    await expect(page.getByRole('button', { name: 'Ride horse', exact: true })).toBeEnabled()
    await message.click()
    await expect(message).toBeFocused()
    await expect(history).toBeVisible()
    await message.fill('@')
    await expect(recipients).toBeVisible()
    const everyone = page.getByRole('option', { name: /@All/ })
    await expect.poll(() => controlGeometry(everyone)).toEqual(usableGeometry)
    await everyone.click()
    await message.fill('Responsive draft')
    await send.click({ trial: true })
    await expect.poll(() => controlGeometry(message)).toEqual(usableGeometry)
    await canvas.click({ position: { x: 12, y: 100 } })
    await expect(history).toHaveCount(0)
    await expect(recipients).toHaveCount(0)
    await expect(message).not.toBeFocused()
    await expect(message).toHaveValue('Responsive draft')
    await settings.click()
    await expect(page.getByRole('navigation', { name: 'Settings' })).toBeVisible()
    await settings.click()
    await expect(page.getByRole('navigation', { name: 'Settings' })).toBeHidden()
  })
}

for (const viewport of [
  { width: 1280, height: 480 },
  { width: 900, height: 500 },
  { width: 640, height: 480 },
  { width: 390, height: 320 },
  { width: 320, height: 568 },
]) {
  test(`compact controls are enlarged and status clears chat at ${viewport.width}x${viewport.height}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport)
    await signInAs(page, 'carol')
    await expect(officeFloor(page)).toHaveAttribute('data-scene-ready', 'true')
    for (const control of [
      page.getByRole('textbox', { name: 'Message', exact: true }),
      page.getByRole('button', { name: 'Settings', exact: true }),
    ]) {
      const box = (await control.boundingBox())!
      expect.soft(box.height, 'compact control height').toBeGreaterThanOrEqual(48)
    }
    const officeStatus = page.getByRole('status', { name: 'Office status' })
    await expect(officeStatus).toHaveText(/^Office · \d+ here · \d+, \d+$/)
    const status = (await officeStatus.boundingBox())!
    const bar = (await page.getByRole('region', { name: 'Gather bar', exact: true }).boundingBox())!
    const launcher = (await page
      .getByRole('button', { name: 'Play games', exact: true })
      .boundingBox())!
    expect(launcher.y + launcher.height).toBeLessThan(bar.y)
    expect(status.height).toBeLessThanOrEqual(20)
    expect(launcher.x + launcher.width).toBeLessThan(status.x)
    const overlaps =
      status.x < bar.x + bar.width &&
      status.x + status.width > bar.x &&
      status.y < bar.y + bar.height &&
      status.y + status.height > bar.y
    expect(
      overlaps,
      `Office status ${JSON.stringify(status)} overlaps chat ${JSON.stringify(bar)}`,
    ).toBe(false)
    await page.screenshot({ path: testInfo.outputPath(`office-status-${viewport.width}.png`) })
    const spaced = await officeStatus.evaluate((element) => {
      const original = element.style.letterSpacing
      element.style.letterSpacing = '0.05em'
      const box = element.getBoundingClientRect()
      const card = element.parentElement!.getBoundingClientRect()
      element.style.letterSpacing = original
      return { height: box.height, fits: box.left >= card.left && box.right <= card.right }
    })
    expect(spaced.height, 'wider text still fits on one line').toBeLessThanOrEqual(20)
    expect(spaced.fits, 'the full coordinates stay inside the status card').toBe(true)
  })
}

test('walk under the Office sign, along the inside windows and back out through the doors', async ({
  page,
}) => {
  await signInAs(page, 'carol')
  await expect(officeFloor(page)).toHaveAttribute('data-scene-ready', 'true')
  await walkLobbyTo(page, 'x', 23)
  await walkLobbyTo(page, 'y', 11)
  await captureVerificationViews(page, 'office-lintel')
  await walkLobbyTo(page, 'x', 26)
  await page.keyboard.down('ArrowDown')
  try {
    await walkLobbyTo(page, 'x', 28)
    expect(await lobbyPosition(page, 'y')).toBe(11)
  } finally {
    await page.keyboard.up('ArrowDown')
  }
  await captureVerificationViews(page, 'office-window')
  await walkLobbyTo(page, 'x', 25)
  await walkLobbyTo(page, 'y', 13)
  expect(await lobbyPosition(page, 'x')).toBe(25)
})

test('the viewport check rejects a visible but clipped composer', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 480 })
  await signInAs(page, 'carol')
  await expect(officeFloor(page)).toHaveAttribute('data-scene-ready', 'true')
  const bar = page.getByRole('region', { name: 'Gather bar', exact: true })
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  await expect.poll(() => controlGeometry(message)).toEqual(usableGeometry)
  const originalStyle = await bar.getAttribute('style')
  try {
    await bar.evaluate((element) => {
      element.style.transform = 'translateY(100vh)'
    })
    await expect(message).toBeVisible()
    expect(await controlGeometry(message)).toEqual({
      insideViewport: false,
      receivesPointer: false,
    })
  } finally {
    await bar.evaluate((element, style) => {
      if (style === null) element.removeAttribute('style')
      else element.setAttribute('style', style)
    }, originalStyle)
  }
  await expect.poll(() => controlGeometry(message)).toEqual(usableGeometry)
  await message.click()
  await expect(message).toBeFocused()
})

test('Games opens from the map, protects movement shortcuts and launches Farm at compact size', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await signInAs(page, 'grace')
  const floor = officeFloor(page)
  await expect(floor).toHaveAttribute('data-scene-ready', 'true')
  const launcher = page.getByRole('button', { name: 'Play games', exact: true })
  const dialog = page.getByRole('dialog', { name: 'Games', exact: true })
  await captureVerificationViews(page, 'campus-spawn')
  await launcher.focus()
  await page.keyboard.press('Enter')
  await expect(dialog).toBeVisible()
  await captureVerificationViews(page, 'campus-games')
  await dialog.hover()
  await page.mouse.wheel(0, 120)
  await page.keyboard.press('1')
  await page.keyboard.press('Escape')
  await expect(launcher).toBeFocused()
  await expect(floor).toHaveAttribute('data-mode', 'move')
  await page.setViewportSize({ width: 390, height: 320 })
  await launcher.click()
  for (const name of ['My Base', 'Farm', "Texas Hold'em", 'Water Balloon Arena']) {
    await expect
      .poll(() => controlGeometry(dialog.getByRole('button', { name, exact: true })))
      .toEqual(usableGeometry)
  }
  await page.screenshot({ path: testInfo.outputPath('office-games-compact.png') })
  await dialog.getByRole('button', { name: 'Farm', exact: true }).click()
  await dismissFarmSummary(page)
  await expect(launcher).toBeHidden()
  await page.getByRole('button', { name: 'Exit game', exact: true }).click()
  await expect(launcher).toBeVisible()
  await expect(floor).toHaveAttribute('data-scene-ready', 'true')
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveCount(1)
})

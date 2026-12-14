import { dismissFarmSummary, openFarm } from '#e2e/support/farm.ts'
import { signInAs } from '#e2e/support/auth.ts'
import { farmFixture, objects, record } from '#e2e/support/farm-fixture.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { officeFloor } from '#e2e/support/lobby.ts'
import { captureVerificationViews } from '#e2e/support/verification.ts'

test.describe('Farm on a short touch screen', () => {
  test.use({ viewport: { width: 390, height: 320 }, hasTouch: true, isMobile: true })

  test('seed details and Plant fit together before scrolling', async ({ page, request }) => {
    await signInAs(page, 'grace')
    await openFarm(page)
    const fixture = await farmFixture(request, 'Grace')
    try {
      await fixture.update((state) => {
        record(state.seeds).radish = 4
      })
      const farm = page.getByRole('region', { name: 'Farm', exact: true })
      await farm.getByRole('button', { name: 'Market', exact: true }).first().tap()
      const market = farm.getByRole('dialog', { name: 'Market', exact: true })
      const card = market
        .getByRole('article')
        .filter({ has: page.getByRole('button', { name: 'White Radish', exact: true }) })
      const plant = card.getByRole('button', { name: 'Plant', exact: true })
      await expect(card.getByRole('tooltip')).toBeInViewport({ ratio: 1 })
      await expect(plant).toBeInViewport({ ratio: 1 })
      await plant.tap()
      await expect(market).toBeHidden()
      await expect(farm.getByRole('group', { name: 'Choose a plot' })).toBeVisible()
    } finally {
      await page.close()
      await fixture.restore()
    }
  })
})

test('farm controls, flowers and dialogs fit phone, landscape and desktop sizes', async ({
  page,
  request,
}) => {
  await signInAs(page, 'grace')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Grace')
  try {
    await fixture.update((state) => {
      state.coins = 500
      record(state.seeds).radish = 4
      record(state.seeds).daisy = 2
      Object.assign(objects(state.plots)[0], { cropId: null, plantedAt: 0, withered: false })
    })
    const farm = page.getByRole('region', { name: 'Farm', exact: true })
    await expect(farm.getByRole('group', { name: 'Choose a plot', exact: true })).toBeVisible()
    for (const viewport of [
      { width: 320, height: 568 },
      { width: 390, height: 320 },
      { width: 360, height: 800 },
      { width: 844, height: 390 },
      { width: 1366, height: 768 },
      { width: 1280, height: 720 },
      { width: 900, height: 500 },
    ]) {
      await page.setViewportSize(viewport)
      const dock = farm.getByRole('navigation', { name: 'Tools', exact: true })
      for (const name of ['Shovel', 'Backpack']) {
        await expect(dock.getByRole('button', { name, exact: true })).toBeInViewport({
          ratio: 0.98,
        })
      }
      await page.screenshot({
        path: `../../output/playwright/farm-responsive-${viewport.width}.png`,
      })
      for (const name of ['Market', 'Barn', 'Menu']) {
        const button = farm.getByRole('button', { name, exact: true }).first()
        await expect(button).toBeVisible()
        await button.click({ trial: true })
        const bounds = await button.boundingBox()
        expect(bounds!.x).toBeGreaterThanOrEqual(0)
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width)
        expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height)
      }
      await farm.getByRole('button', { name: 'Market', exact: true }).first().click()
      const market = farm.getByRole('dialog', { name: 'Market', exact: true })
      await expect(
        market.getByRole('button', { name: 'Plant', exact: true }).first(),
      ).toBeInViewport({
        ratio: 1,
      })
      await market.getByRole('button', { name: 'Daisy', exact: true }).click()
      await expect(market.getByRole('alertdialog')).toHaveAccessibleName('Confirm purchase')
      const buy = market.getByRole('alertdialog').getByRole('button', { name: 'Buy', exact: true })
      await expect(buy).toBeEnabled()
      await expect(buy).toBeInViewport({ ratio: 1 })
      await expect(market.getByRole('heading', { name: 'Confirm purchase' })).toBeInViewport({
        ratio: 1,
      })
      await expect(market.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused()
      await buy.click({ trial: true })
      const bounds = await market.boundingBox()
      expect(bounds!.x).toBeGreaterThanOrEqual(8)
      expect(bounds!.y).toBeGreaterThanOrEqual(8)
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width - 8)
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height - 8)
      await expect
        .poll(() => market.evaluate((element) => element.scrollWidth <= element.clientWidth))
        .toBe(true)
      await page.screenshot({ path: `../../output/playwright/farm-flower-${viewport.width}.png` })
      await market.getByRole('button', { name: 'Close', exact: true }).click()
    }
    const plot = farm.locator('.farm-plot-hit[data-plot="0"]')
    const status = farm.locator('#farm-plot-status-0')
    await plot.click()
    await farm.getByRole('button', { name: 'Daisy', exact: true }).click()
    await expect(status).toHaveAttribute('data-stage', 'seed')
    await fixture.update((state) => {
      const plots = objects(state.plots)
      expect(plots[0].cropId).toBe('daisy')
      plots[0].plantedAt = Date.now() - 61 * 60_000
    })
    await expect(status).toHaveAttribute('data-stage', 'mature')
    await page.setViewportSize({ width: 360, height: 800 })
    await page.screenshot({ path: '../../output/playwright/farm-flower-harvest.png' })
    await plot.click()
    await expect(status).toHaveAttribute('data-stage', 'withered')
    await page.reload()
    await openFarm(page)
    await expect(status).toHaveAttribute('data-stage', 'withered')
    await captureVerificationViews(page, 'farm-responsive')
  } finally {
    await page.close()
    await fixture.restore()
  }
})

test('animal market uses the viewport and keeps the selected enclosure visible', async ({
  page,
}) => {
  await signInAs(page, 'grace')
  await openFarm(page)
  const farm = page.getByRole('region', { name: 'Farm', exact: true })
  await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
  const entry = farm.getByRole('button', { name: 'Animal market', exact: true })
  await entry.click()
  const market = farm.getByRole('dialog', { name: 'Animal market', exact: true })
  const hen = market.getByRole('button', { name: 'Hen', exact: true })
  await expect(hen).toBeVisible()
  await market.evaluate(async (node) => {
    await Promise.all(node.getAnimations().map((animation) => animation.finished))
  })
  await captureVerificationViews(page, 'animal-market')
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 844, height: 390 },
    { width: 320, height: 568 },
    { width: 390, height: 320 },
  ]) {
    await page.setViewportSize(viewport)
    await expect
      .poll(async () => {
        const box = (await market.boundingBox())!
        return (
          box.width >= Math.min(800, viewport.width - 32) &&
          box.x >= 8 &&
          box.y >= 8 &&
          box.x + box.width <= viewport.width - 8 &&
          box.y + box.height <= viewport.height - 8
        )
      })
      .toBe(true)
    await expect
      .poll(() => market.evaluate((node) => node.scrollWidth <= node.clientWidth))
      .toBe(true)
    await expect(hen).toBeInViewport({ ratio: 0.98 })
    await market.getByRole('button', { name: 'Pen', exact: true }).click()
    await expect(market.getByRole('button', { name: 'Pen', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await market.getByRole('button', { name: 'Nest', exact: true }).click()
    await expect(hen).toBeVisible()
  }
  await page.keyboard.press('Escape')
  await expect(market).toBeHidden()
  await expect(entry).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(market).toBeVisible()
  await market.getByRole('button', { name: 'Close', exact: true }).click()
  await farm.locator('.farm-trough').click()
  const feed = farm.getByRole('dialog', { name: 'Add fodder', exact: true })
  await expect(feed.getByRole('button', { name: 'Close', exact: true })).toBeInViewport({
    ratio: 1,
  })
  await feed.getByRole('button', { name: 'Close', exact: true }).click()
  await farm.locator('.farm-scene-rail summary').click()
  await farm.getByRole('button', { name: 'Training', exact: true }).click()
  const training = farm.getByRole('dialog', { name: 'Training', exact: true })
  await expect(training).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(training).toBeHidden()
  await farm.getByRole('button', { name: 'Workshop', exact: true }).click()
  await farm.getByRole('button', { name: 'Workshop inventory', exact: true }).click()
  const inventory = farm.getByRole('dialog', { name: 'Workshop inventory', exact: true })
  await expect(inventory).toBeVisible()
  await page.setViewportSize({ width: 900, height: 500 })
  await expect
    .poll(async () => {
      const box = (await inventory.boundingBox())!
      const hud = (await farm.locator('.farm-hud').boundingBox())!
      const tools = (await farm.locator('.farm-scene-rail').boundingBox())!
      return box.width >= 475 && box.y > hud.y + hud.height && box.y + box.height < tools.y
    })
    .toBe(true)
  await inventory.getByRole('button', { name: 'Close', exact: true }).click()
})

test('Farm shows the meadow until the field and its controls are ready', async ({ page }) => {
  await signInAs(page, 'grace')
  const image = /\/crop-seed\.webp$/
  const gate = Promise.withResolvers<void>()
  await page.route(image, async (route) => {
    await gate.promise
    await route.continue()
  })
  const farm = page.getByRole('region', { name: 'Farm', exact: true })
  const stage = farm.locator('.farm-scene-canvas')
  const canvas = stage.locator('canvas')
  const launch = page.getByRole('button', { name: 'Play games', exact: true })
  try {
    await launch.click()
    const dialog = page.getByRole('dialog', { name: 'Games', exact: true })
    await Promise.all([
      page.waitForRequest(image),
      dialog.getByRole('button', { name: 'Farm', exact: true }).click(),
    ])
    await expect(canvas).toBeAttached()
    await expect(canvas).toBeHidden()
    await expect(stage.locator('..')).toHaveCSS('background-image', /farm-scene-v2\.webp/)
    await expect(farm.locator('.farm-loading')).toBeVisible()
    await expect(farm.locator('.farm-chrome')).toBeHidden()
    await captureVerificationViews(page, 'loading-field')
  } finally {
    gate.resolve()
  }
  await expect(canvas).toBeVisible()
  await dismissFarmSummary(page)
  await expect(farm.locator('.farm-loading')).toBeHidden()
  await expect(farm.locator('.farm-chrome')).toBeVisible()
  await farm.getByRole('button', { name: 'Exit game', exact: true }).click()
  await expect(launch).toBeVisible()
  await expect(officeFloor(page)).toHaveAttribute('data-scene-ready', 'true')
})

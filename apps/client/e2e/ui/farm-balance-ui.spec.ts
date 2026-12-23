import { signInAs } from '#e2e/support/auth.ts'
import { openFarm } from '#e2e/support/farm.ts'
import {
  farmFixture,
  establishFarm,
  populateFarm,
  record,
  objects,
} from '#e2e/support/farm-fixture.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test('market confirms purchases, seeds plant repeatedly, and real pond fish swim and persist', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await signInAs(page, 'heidi')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Heidi')
  try {
    await fixture.update((state) => {
      establishFarm(state)
      state.level = 55
      for (const plot of objects(state.plots)) {
        Object.assign(plot, {
          cropId: null,
          season: 0,
          plantedAt: 0,
          withered: false,
          reducedMs: 0,
        })
        delete plot.timingVersion
      }
    })
    const farm = page.getByRole('region', { name: 'Farm', exact: true })
    await expect(farm.getByLabel('Coins: 1000000', { exact: true })).toBeVisible()
    const initial = await fixture.read()
    const held = record(initial.seeds).radish as number
    await farm.getByRole('button', { name: 'Market', exact: true }).first().click()
    const market = farm.getByRole('dialog', { name: 'Market', exact: true })
    await market.getByRole('button', { name: 'White Radish', exact: true }).click()
    let confirm = market.getByRole('alertdialog', { name: 'Confirm purchase', exact: true })
    await expect(confirm).toBeVisible()
    expect(record((await fixture.read()).seeds).radish).toBe(held)
    await page.keyboard.press('Escape')
    await expect(market).toBeVisible()
    await expect(confirm).toBeHidden()
    await market.getByRole('button', { name: 'White Radish', exact: true }).click()
    confirm = market.getByRole('alertdialog', { name: 'Confirm purchase', exact: true })
    await confirm.getByRole('spinbutton', { name: 'Quantity', exact: true }).fill('2')
    await confirm.getByRole('button', { name: 'Buy', exact: true }).click()
    await expect(market.locator('.farm-toast')).toBeInViewport({ ratio: 1 })
    await expect.poll(async () => record((await fixture.read()).seeds).radish).toBe(held + 2)
    await page.screenshot({ path: 'output/playwright/farm-balance-market.png' })
    await market.getByRole('button', { name: 'Close', exact: true }).click()
    await farm.getByRole('button', { name: 'Backpack', exact: true }).click()
    await farm.getByRole('button', { name: 'White Radish', exact: true }).click()
    await expect(farm.locator('.farm-seed-in-hand')).toBeVisible()
    await expect(farm.locator('.farm-plot-hit').first()).toHaveCSS(
      'cursor',
      /url\("data:image\/png/,
    )
    for (const index of [0, 1]) {
      await farm.locator(`.farm-plot-hit[data-plot="${index}"]`).click()
      await expect
        .poll(async () => objects((await fixture.read()).plots)[index].cropId)
        .toBe('radish')
    }
    const planted = objects((await fixture.read()).plots)[0]
    expect(planted.timingVersion).toBe(2)
    const cursor = () =>
      farm
        .locator('.farm-plot-hit')
        .first()
        .evaluate((node) => getComputedStyle(node).cursor)
    const seedCursor = await cursor()
    await farm.getByRole('button', { name: 'Water', exact: true }).click()
    await expect.poll(cursor).toMatch(/^url\("data:image\/png/)
    expect(await cursor()).not.toBe(seedCursor)
    await farm.getByRole('button', { name: 'Fishing pond', exact: true }).click()
    const pond = farm.getByRole('dialog', { name: 'Fishing pond', exact: true })
    await pond.getByRole('button', { name: 'Fish nursery', exact: true }).first().click()
    await expect(pond.getByText(/Pond slot/)).toHaveCount(0)
    for (const offer of await pond.locator('.farm-fish-offer').all())
      expect((await offer.boundingBox())!.width).toBeGreaterThan(100)
    await page.screenshot({ path: '../../output/playwright/farm-pond-nursery.png' })
    await pond.getByRole('button', { name: 'Ornamental', exact: true }).click()
    await expect(pond.locator('.farm-fish-offer')).toHaveCount(6)
    await pond.getByRole('button', { name: 'Freshwater', exact: true }).click()
    await pond.locator('[data-fish="carp"] button').click()
    confirm = pond.getByRole('alertdialog', { name: 'Confirm purchase', exact: true })
    await expect(confirm).toBeVisible()
    expect(objects(record((await fixture.read()).production).pondSlots)).toHaveLength(0)
    await confirm.getByRole('spinbutton').fill('2')
    await confirm.getByRole('button', { name: 'Buy', exact: true }).click()
    await expect(pond.locator('.farm-pond-swimmer')).toHaveCount(2)
    await expect(pond.locator('.farm-pond-fish')).toHaveCount(1)
    await expect(pond).toContainText('2 / 2 stocked')
    await pond.getByRole('button', { name: 'Close', exact: true }).click()
    const outside = farm.locator('.farm-pond-building .farm-pond-swimmer').first()
    const initialX = (await outside.boundingBox())!.x
    await expect
      .poll(async () => Math.abs((await outside.boundingBox())!.x - initialX))
      .toBeGreaterThan(1)
    await page.screenshot({ path: 'output/playwright/farm-pond-outside.png' })
    await farm.getByRole('button', { name: 'Fishing pond', exact: true }).click()
    await page.mouse.move(0, 0)
    const swimmer = pond.locator('.farm-pond-swimmer[data-fish="carp"]').first()
    const start = await swimmer.boundingBox()
    await expect
      .poll(async () => Math.abs((await swimmer.boundingBox())!.x - start!.x))
      .toBeGreaterThan(1)
    await page.screenshot({ path: 'output/playwright/farm-balance-pond.png' })
    await fixture.update((state) => {
      for (const fish of objects(record(state.production).pondSlots))
        fish.placedAt = Date.now() - 1_800_000 - 1000
    })
    await expect(swimmer).toHaveAttribute('data-state', 'ready')
    await pond.locator('.farm-pond-fish').press('Enter')
    await expect
      .poll(async () => objects(record((await fixture.read()).production).pondSlots).length)
      .toBe(0)
    await page.reload()
    await openFarm(page)
    expect(objects((await fixture.read()).plots)[0].cropId).toBe('radish')
    expect(objects(record((await fixture.read()).production).pondSlots)).toHaveLength(0)
    expect(record(record((await fixture.read()).production).fish).carp).toBe(108)
    await fixture.update((state) => {
      record(state.production).workshop = 1
    })
    await farm.getByRole('button', { name: 'Workshop', exact: true }).click()
    await farm.locator('[data-machine="0"][data-state="idle"]').click()
    await farm.getByRole('button', { name: 'Aquatics', exact: true }).click()
    await expect(farm.locator('[data-recipe]')).toHaveCount(13)
    await farm.locator('[data-recipe="carp-soup"]').click()
    await farm.getByRole('button', { name: 'Make Carp Soup', exact: true }).click()
    await expect
      .poll(async () => record(record((await fixture.read()).production).fish).carp)
      .toBe(106)
    await fixture.update((state) => {
      objects(record(state.production).machines)[0].readyAt = Date.now() - 1000
    })
    await farm.getByRole('button', { name: 'Collect product', exact: true }).click()
    await expect
      .poll(async () => record(record((await fixture.read()).production).products)['carp-soup'])
      .toBe(1)
  } finally {
    await page.close()
    await fixture.restore()
  }
})

test('training consumes crops once, home returns to the field, and the shared pasture fits compact frames', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await signInAs(page, 'heidi')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Heidi')
  try {
    await fixture.update((state) => {
      establishFarm(state)
      state.pastureProgress = { level: 1, xp: 0 }
      state.workshopProgress = { level: 1, xp: 0 }
    })
    const farm = page.getByRole('region', { name: 'Farm', exact: true })
    await expect(farm.getByLabel('Coins: 1000000', { exact: true })).toBeVisible()
    await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
    await farm.getByRole('button', { name: 'Training', exact: true }).click()
    const training = farm.getByRole('dialog', { name: 'Training', exact: true })
    await training.getByRole('spinbutton', { name: 'White Radish', exact: true }).fill('2')
    await training.getByRole('spinbutton', { name: /Carrot/i }).fill('1')
    await page.screenshot({ path: 'output/playwright/farm-training-mixed.png' })
    for (const size of [
      { width: 900, height: 500 },
      { width: 640, height: 480 },
      { width: 390, height: 320 },
    ]) {
      await page.setViewportSize(size)
      await expect
        .poll(() =>
          training.evaluate(
            (node) =>
              node.scrollWidth <= node.clientWidth &&
              node.getBoundingClientRect().bottom <= innerHeight,
          ),
        )
        .toBe(true)
      await training.getByRole('button', { name: 'Training', exact: true }).scrollIntoViewIfNeeded()
      await expect(training.getByRole('button', { name: 'Training', exact: true })).toBeInViewport()
    }
    await page.setViewportSize({ width: 1440, height: 900 })
    const before = await fixture.read()
    await training.getByRole('button', { name: 'Training', exact: true }).click()
    await training.getByRole('button', { name: 'Confirm training', exact: true }).click()
    await expect.poll(async () => record((await fixture.read()).pastureProgress).xp).toBe(15)
    const after = await fixture.read()
    expect(after.coins).toBe((before.coins as number) - 15)
    expect(record(after.barn).radish).toBe((record(before.barn).radish as number) - 2)
    await expect(training).not.toContainText('Next session:')
    await expect(training.getByRole('button', { name: 'Training', exact: true })).toBeDisabled()
    await training.getByRole('button', { name: 'Close', exact: true }).click()
    await farm.getByRole('button', { name: 'Back to my farm', exact: true }).click()
    await expect(farm.locator('[data-scene="pasture"]')).toBeHidden()
    await fixture.update((state) => {
      populateFarm(state)
      state.level = 55
      state.pastureProgress = { level: 55, xp: 0 }
      const animals = objects(record(state.production).animals)
      for (const [index, species] of [
        [0, 'penguin'],
        [1, 'turkey'],
        [2, 'squirrel'],
        [6, 'flamingo'],
        [7, 'horse'],
        [8, 'elephant'],
      ] as const) {
        Object.assign(animals[index], {
          species,
          timingVersion: 2,
          placedAt: Date.now() - 14 * 86_400_000,
        })
      }
    })
    await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
    await expect(farm.locator('[data-animal-id]')).toHaveCount(12)
    for (const species of ['penguin', 'turkey', 'squirrel', 'flamingo', 'horse', 'elephant'])
      await expect(farm.locator(`[data-species="${species}"]`)).toBeVisible()
    const cat = farm.locator('.farm-pasture-cat')
    await expect(cat.locator('.farm-small-bubble')).toHaveCount(0)
    await expect(cat).toHaveCSS('width', '56px')
    const catBox = (await cat.boundingBox())!
    await page.screenshot({
      path: 'output/playwright/farm-cat-fixed.png',
      clip: {
        x: Math.max(0, catBox.x - 70),
        y: Math.max(0, catBox.y - 70),
        width: 220,
        height: 220,
      },
    })
    await page.screenshot({ path: 'output/playwright/farm-balance-pasture.png' })
    for (const size of [
      { width: 900, height: 500 },
      { width: 640, height: 480 },
      { width: 390, height: 320 },
    ]) {
      await page.setViewportSize(size)
      const home = farm.getByRole('button', { name: 'Back to my farm', exact: true })
      await expect(home).toBeVisible()
      await expect
        .poll(async () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        .toBe(true)
      await expect
        .poll(async () => {
          const bounds = await home.boundingBox()
          return (
            bounds !== null &&
            bounds.x >= 0 &&
            bounds.y >= 0 &&
            bounds.x + bounds.width <= size.width &&
            bounds.y + bounds.height <= size.height
          )
        })
        .toBe(true)
    }
    await page.screenshot({ path: 'output/playwright/farm-balance-compact.png' })
    await farm.getByRole('button', { name: 'Back to my farm', exact: true }).click()
    await expect(farm.locator('.farm-field-controls')).toBeVisible()
  } finally {
    await page.close()
    await fixture.restore()
  }
})

test('hungry animals lie down with a sad-face badge and get up after fodder', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await signInAs(page, 'heidi')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Heidi')
  try {
    await fixture.update((state) => {
      populateFarm(state)
      const stock = record(state.production)
      stock.fodder = 0
      for (const animal of objects(stock.animals)) animal.readyBatches = 0
    })
    const farm = page.getByRole('region', { name: 'Farm', exact: true })
    await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
    await page.mouse.move(0, 0)
    const cow = farm.locator('[data-species="cow"]')
    await expect(cow).toHaveAttribute('data-paused', 'true')
    await expect(cow).toHaveAttribute('data-animation-state', 'resting')
    await expect(cow).toHaveAttribute('data-animation-sheet', 'action')
    await expect(cow.locator('.farm-hungry-icon')).toBeVisible()
    await expect(cow.locator('.farm-small-bubble')).toHaveAttribute(
      'aria-label',
      'Hungry · resting until you add fodder',
    )
    const rested = await cow.boundingBox()
    await page.waitForTimeout(500)
    expect(await cow.boundingBox()).toEqual(rested)
    await page.screenshot({ path: '../../output/playwright/farm-hungry-resting.png' })
    await fixture.update((state) => {
      record(state.production).fodder = 100
    })
    await expect(cow).toHaveAttribute('data-paused', 'false')
    await expect(cow.locator('.farm-hungry-icon')).toHaveCount(0)
    await expect(cow).not.toHaveAttribute('data-animation-state', 'resting')
  } finally {
    await page.close()
    await fixture.restore()
  }
})

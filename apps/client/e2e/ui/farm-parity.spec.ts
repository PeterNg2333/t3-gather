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
import type { Locator } from '@playwright/test'

const animalPosition = (animal: Locator) =>
  animal.evaluate((button) => {
    const style = getComputedStyle(button)
    return {
      left: style.left,
      top: style.top,
      width: style.width,
      height: style.height,
      translate: style.translate,
      transform: style.transform,
    }
  })

test('farm progress cannot unlock pasture or workshop purchases and production grants its own XP', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000)
  await signInAs(page, 'heidi')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Heidi')
  try {
    await fixture.update((farm) => {
      establishFarm(farm)
      farm.pastureProgress = { level: 1, xp: 0 }
      farm.workshopProgress = { level: 1, xp: 0 }
      record(farm.production).workshop = 1
    })
    const farm = page.getByRole('region', { name: 'Farm', exact: true })
    await expect(farm.getByLabel('Coins: 1000000', { exact: true })).toBeVisible()
    await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
    await farm.getByRole('button', { name: 'Animal market', exact: true }).click()
    const market = farm.getByRole('dialog', { name: 'Animal market', exact: true })
    await expect(market.locator('[data-species="swan"] button')).toBeDisabled()
    const hen = market.locator('[data-species="chicken"] button')
    await expect(hen).toBeEnabled()
    await hen.click()
    await market
      .getByRole('alertdialog', { name: 'Confirm purchase', exact: true })
      .getByRole('button', { name: 'Buy', exact: true })
      .click()
    await expect
      .poll(async () => objects(record((await fixture.read()).production).animals).length)
      .toBe(1)
    await page.keyboard.press('Escape')
    await fixture.update((state) => {
      const stock = record(state.production)
      Object.assign(objects(stock.animals)[0], {
        placedAt: Date.now() - 3_600_000,
        lastProducedAt: Date.now(),
        cyclesDone: 1,
        readyBatches: 1,
      })
      stock.fodder = 100
    })
    const collect = farm.getByRole('button', { name: 'Collect all produce', exact: true })
    await expect(collect).toBeEnabled()
    await collect.click()
    await expect
      .poll(async () => record((await fixture.read()).pastureProgress).xp)
      .toBeGreaterThan(0)
    expect((await fixture.read()).xp).toBe(0)
    await farm.getByRole('button', { name: 'Workshop', exact: true }).click()
    await farm.locator('.farm-world-machine[data-machine="0"]').click()
    const machine = farm.getByRole('dialog', { name: 'Machine 1', exact: true })
    await machine.getByRole('button', { name: 'Goods', exact: true }).click()
    await machine.locator('[data-recipe="royal-feast"]').click()
    await expect(machine.getByRole('button', { name: /^Make / })).toBeDisabled()
    await machine.getByRole('button', { name: 'Back', exact: true }).click()
    await machine.locator('[data-recipe="cream"]').click()
    await machine.getByRole('button', { name: /^Make / }).click()
    await expect
      .poll(async () => objects(record((await fixture.read()).production).machines).length)
      .toBe(1)
    await fixture.update((state) => {
      objects(record(state.production).machines)[0].readyAt = Date.now() - 1000
    })
    await machine.getByRole('button', { name: 'Collect product', exact: true }).click()
    await expect
      .poll(async () => record((await fixture.read()).workshopProgress).xp)
      .toBeGreaterThan(0)
    const saved = await fixture.read()
    await page.reload()
    await openFarm(page)
    expect((await fixture.read()).pastureProgress).toEqual(saved.pastureProgress)
    expect((await fixture.read()).workshopProgress).toEqual(saved.workshopProgress)
    expect((await fixture.read()).xp).toBe(0)
  } finally {
    await page.close()
    await fixture.restore()
  }
})

for (const [width, height] of [
  [1440, 900],
  [900, 500],
  [640, 480],
  [390, 320],
] as const) {
  test(`farm controls remain readable and actionable at ${width}x${height}`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width, height })
    await signInAs(page, 'heidi')
    await openFarm(page)
    const fixture = await farmFixture(request, 'Heidi')
    try {
      await fixture.update(populateFarm)
      const farm = page.getByRole('region', { name: 'Farm', exact: true })
      await expect(farm.getByLabel('Coins: 1000000', { exact: true })).toBeVisible()
      const tools = farm.locator('.farm-bottom-tools')
      const buttons = tools.locator('button:visible')
      await expect(buttons).toHaveCount(9)
      expect(
        await buttons.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label'))),
      ).toEqual([
        'Shovel',
        'Backpack',
        'Water',
        'Spray',
        'Weed',
        'Harvest',
        'Harvest all',
        'Warehouse',
        'Toolbox',
      ])
      for (const button of await buttons.all()) {
        await button.scrollIntoViewIfNeeded()
        const rect = await button.boundingBox()
        expect(rect!.width).toBeGreaterThanOrEqual(44)
        expect(rect!.height).toBeGreaterThanOrEqual(44)
        const font = await button.evaluate(
          (element) =>
            (parseFloat(getComputedStyle(element).fontSize) *
              element.getBoundingClientRect().width) /
            parseFloat(getComputedStyle(element).width),
        )
        expect(font).toBeGreaterThanOrEqual(11.9)
        if (await button.isEnabled()) await button.click({ trial: true })
      }
      for (const button of [buttons.first(), buttons.last()]) {
        await button.scrollIntoViewIfNeeded()
        await button.hover()
        const hint = tools.getByRole('tooltip')
        await expect(hint).toBeVisible()
        await expect(hint).not.toBeEmpty()
        const hintBox = (await hint.boundingBox())!
        const farmBox = (await farm.boundingBox())!
        expect(hintBox.x).toBeGreaterThanOrEqual(farmBox.x)
        expect(hintBox.x + hintBox.width).toBeLessThanOrEqual(farmBox.x + farmBox.width)
        await button.focus()
        await page.mouse.move(1, 1)
        await expect(hint).toBeVisible()
      }
      await buttons.first().scrollIntoViewIfNeeded()
      await buttons.last().blur()
      const entrance = farm.getByRole('button', { name: 'Pasture', exact: true })
      await expect(entrance).toHaveText(/To pasture/)
      const sign = (await entrance.boundingBox())!
      const signFont = await entrance
        .locator('.farm-direction-sign')
        .evaluate(
          (element) =>
            (parseFloat(getComputedStyle(element).fontSize) *
              element.getBoundingClientRect().width) /
            parseFloat(getComputedStyle(element).width),
        )
      expect(signFont).toBeGreaterThanOrEqual(12.5)
      const dock = (await tools.boundingBox())!
      expect(sign.width).toBeGreaterThanOrEqual(95)
      expect(sign.x + sign.width).toBeLessThanOrEqual(dock.x)
      await entrance.click({ trial: true })
      for (const plot of await farm.locator('.farm-plot-hit[data-stage]').all()) {
        await plot.click({ trial: true })
      }
      await page.screenshot({ path: `../../output/playwright/farm-parity-${width}x${height}.png` })
      if (width === 1440) {
        for (const name of ['Shovel', 'Water', 'Spray', 'Weed', 'Harvest']) {
          const button = tools.getByRole('button', { name, exact: true })
          await button.click()
          await expect(button).toHaveAttribute('aria-pressed', 'true')
        }
        for (const [name, title] of [
          ['Backpack', 'Choose a seed'],
          ['Warehouse', 'Barn'],
          ['Toolbox', 'Tools'],
        ]) {
          await tools.getByRole('button', { name, exact: true }).click()
          const panel = farm.getByRole('dialog', { name: title, exact: true })
          await expect(panel).toBeVisible()
          await page.keyboard.press('Escape')
          await expect(panel).toBeHidden()
        }
      }
      await farm.getByRole('button', { name: 'Fishing pond', exact: true }).click()
      const pond = farm.getByRole('dialog', { name: 'Fishing pond', exact: true })
      expect(await pond.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
        true,
      )
      const close = pond.getByRole('button', { name: 'Close', exact: true })
      await close.click({ trial: true })
      await page.keyboard.press('Escape')
      await expect(pond).toBeHidden()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
    } finally {
      await page.close()
      await fixture.restore()
    }
  })
}

test.describe('pasture animation', () => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 320 },
  ]) {
    test(`animals and flies move with clickable hit areas at ${viewport.width}x${viewport.height}`, async ({
      page,
      request,
    }) => {
      await page.setViewportSize(viewport)
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await signInAs(page, 'heidi')
      await openFarm(page)
      const fixture = await farmFixture(request, 'Heidi')
      try {
        await fixture.update((state) => {
          populateFarm(state)
          record(state.production).mosquitoClearedAt = Date.now() - 3_600_000
          record(state.production).poopClearedAt = Date.now() - 3_600_000
        })
        const farm = page.getByRole('region', { name: 'Farm', exact: true })
        await expect(farm.getByLabel('Coins: 1000000', { exact: true })).toBeVisible()
        await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
        const cow = farm.locator('.farm-world-animal[data-species="cow"]')
        const hen = farm.locator('.farm-world-animal[data-species="chicken"]')
        const cowArt = await cow.locator('.farm-animal-sprite').boundingBox()
        const henArt = await hen.locator('.farm-animal-sprite').boundingBox()
        expect(henArt!.height).toBeLessThan(cowArt!.height * 0.7)
        await page.bringToFront()
        await page.clock.install()
        await page.mouse.move(1, 1)
        const startingPosition = await animalPosition(cow)
        const start = (await cow.boundingBox())!
        let cowDistance = 0
        let animationElapsed = 0
        await expect
          .poll(
            async () => {
              if (animationElapsed < 12_000) {
                await page.clock.runFor(250)
                animationElapsed += 250
              }
              const current = (await cow.boundingBox())!
              cowDistance = Math.hypot(current.x - start.x, current.y - start.y)
              return cowDistance
            },
            { timeout: 12_000, intervals: [0] },
          )
          .toBeGreaterThan(viewport.width < 500 ? 10 : 24)
        expect(await animalPosition(cow)).not.toEqual(startingPosition)
        const fly = farm.locator('.farm-pasture-mosquito[data-fly]').first()
        await expect(fly).toBeVisible()
        const flyStart = (await fly.boundingBox())!
        let flyDistance = 0
        await expect
          .poll(async () => {
            const current = (await fly.boundingBox())!
            flyDistance = Math.hypot(current.x - flyStart.x, current.y - flyStart.y)
            return flyDistance
          })
          .toBeGreaterThan(viewport.width < 500 ? 5 : 12)
        console.log(
          `Local motion ${viewport.width}x${viewport.height}: cow ${cowDistance.toFixed(1)}px, fly ${flyDistance.toFixed(1)}px`,
        )
        await page.screenshot({
          path: `../../output/playwright/farm-parity-pasture-${viewport.width}.png`,
        })
        await fly.hover()
        await expect(fly).toHaveCSS('animation-play-state', 'paused')
        await expect(fly.locator('.farm-mosquito-wings')).toHaveCSS(
          'animation-play-state',
          'running',
        )
        const wings = await fly
          .locator('.farm-mosquito-wings')
          .evaluate((image) =>
            image.getAnimations().map((animation) => Number(animation.currentTime)),
          )
        await expect
          .poll(() =>
            fly
              .locator('.farm-mosquito-wings')
              .evaluate((image) =>
                image.getAnimations().map((animation) => Number(animation.currentTime)),
              ),
          )
          .not.toEqual(wings)
        const poop = farm.locator('[data-hazard="poop"]')
        await expect(poop).toHaveCount(3)
        const piles = await poop.evaluateAll((buttons) =>
          buttons.map((button) => {
            const bounds = button.getBoundingClientRect()
            return { left: bounds.left, right: bounds.right, top: bounds.top }
          }),
        )
        expect(piles[0].right).toBeLessThan(piles[1].left)
        expect(piles[1].right).toBeLessThan(piles[2].left)
        expect(piles[0].top).toBe(piles[2].top)
        expect(
          await poop
            .first()
            .evaluate((button) => getComputedStyle(button, '::after').animationName),
        ).toBe('farm-poop-odor')
        const fliesBefore = await farm.locator('.farm-pasture-mosquito[data-fly]').count()
        await fly.click()
        await expect(farm.locator('.farm-pasture-mosquito[data-fly]')).toHaveCount(fliesBefore - 1)
        await page.mouse.move(1, 1)
        await expect(fly).toHaveCSS('animation-play-state', 'running')
        await expect(
          farm.getByRole('group', { name: 'Farm interface', exact: true }),
        ).toHaveAttribute('aria-busy', 'false')
        const savedBeforeSelection = await fixture.read()
        const revisionBeforeSelection = await fixture.revision()
        await cow.click()
        await expect(cow).toHaveAttribute('data-selected', 'true')
        const care = farm.getByRole('dialog', { name: 'Dairy cow', exact: true })
        await expect(care).toBeVisible()
        await page.mouse.move(1, 1)
        await expect(cow).toHaveAttribute('data-animation-state', 'paused')
        const selectedFrame = await cow.getAttribute('data-frame')
        const selectedPosition = await animalPosition(cow)
        await page.clock.runFor(350)
        expect(await cow.getAttribute('data-frame')).toBe(selectedFrame)
        expect(await animalPosition(cow)).toEqual(selectedPosition)
        expect(await fixture.read()).toEqual(savedBeforeSelection)
        expect(await fixture.revision()).toEqual(revisionBeforeSelection)
        await page.keyboard.press('Escape')
        await expect(care).toBeHidden()
        await expect(cow).toBeFocused()
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await expect(cow).toHaveAttribute('data-animation-state', 'paused')
        await expect(cow).toHaveAttribute('data-frame', '0')
        await expect(farm.locator('.farm-pasture-mosquito[data-fly]').first()).toHaveCSS(
          'animation-name',
          'none',
        )
        expect(
          await poop
            .first()
            .evaluate((button) => getComputedStyle(button, '::after').animationName),
        ).toBe('none')
      } finally {
        await page.close()
        await fixture.restore()
      }
    })
  }
})

test('pond fry actions stay the same size and purchases are separate from fish sales', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 600, height: 600 })
  await signInAs(page, 'heidi')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Heidi')
  try {
    await fixture.update((state) => {
      establishFarm(state)
      state.level = 55
    })
    const farm = page.getByRole('region', { name: 'Farm', exact: true })
    await expect(farm.getByLabel('Coins: 1000000', { exact: true })).toBeVisible()
    await farm.getByRole('button', { name: 'Fishing pond', exact: true }).click()
    const pond = farm.getByRole('dialog', { name: 'Fishing pond', exact: true })
    await pond.getByRole('button', { name: 'Fish nursery', exact: true }).first().click()
    await pond.getByRole('button', { name: /^Pond slot 1 ·/ }).click()
    const shortName = pond.getByRole('button', { name: 'Stock Pond carp fry', exact: true })
    const longName = pond.getByRole('button', { name: 'Stock Golden Arowana fry', exact: true })
    for (const viewport of [
      { width: 600, height: 600 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport)
      await expect(shortName).toContainText('Pond carp')
      await expect(longName).toContainText('Golden Arowana')
      const short = (await shortName.boundingBox())!
      const long = (await longName.boundingBox())!
      expect(Math.abs(short.height - long.height)).toBeLessThan(1)
      expect(Math.abs(short.width - long.width)).toBeLessThan(1)
    }
    await page.setViewportSize({ width: 600, height: 600 })
    await shortName.scrollIntoViewIfNeeded()
    await page.screenshot({ path: '../../output/playwright/farm-parity-pond-nursery.png' })
    await shortName.click()
    const receipt = pond.getByRole('alertdialog', { name: 'Confirm purchase', exact: true })
    const total = await receipt.locator('.farm-trade-total').innerText()
    const cost = Number((total.match(/[\d,]+/)?.[0] ?? '').replaceAll(',', ''))
    expect(cost).toBeGreaterThan(0)
    await receipt.getByRole('button', { name: 'Buy', exact: true }).click()
    await expect
      .poll(async () => objects(record((await fixture.read()).production).pondSlots).length)
      .toBe(1)
    await expect.poll(async () => (await fixture.read()).coins).toBe(1_000_000 - cost)
    await expect(pond.getByRole('button', { name: 'Sell', exact: true })).toHaveCount(0)
    await pond.getByRole('button', { name: 'Fish storage', exact: true }).click()
    await expect(pond.getByRole('button', { name: /^Stock .* fry$/ })).toHaveCount(0)
    const carp = pond.locator('[data-fish="carp"]')
    const sale = pond.getByRole('alertdialog', { name: 'Confirm sale', exact: true })
    const heldCarp = async () => Number(record(record((await fixture.read()).production).fish).carp)
    const held = await heldCarp()
    expect(held).toBeGreaterThan(1)
    await carp.getByRole('button', { name: 'Sell', exact: true }).click()
    const quantity = sale.getByRole('spinbutton', { name: 'Quantity', exact: true })
    await expect(quantity).toHaveValue(String(held))
    await quantity.fill('1')
    await sale.getByRole('button', { name: 'Sell', exact: true }).click()
    await expect.poll(heldCarp).toBe(held - 1)
    await carp.getByRole('button', { name: 'Sell', exact: true }).click()
    await sale.getByRole('button', { name: 'Sell', exact: true }).click()
    await expect
      .poll(async () => record(record((await fixture.read()).production).fish).carp)
      .toBe(0)
    await page.reload()
    await openFarm(page)
    expect(objects(record((await fixture.read()).production).pondSlots)).toHaveLength(1)
    expect(record(record((await fixture.read()).production).fish).carp).toBe(0)
  } finally {
    await page.close()
    await fixture.restore()
  }
})

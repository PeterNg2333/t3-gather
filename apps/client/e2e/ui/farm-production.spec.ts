import { signInAs } from '#e2e/support/auth.ts'
import { clickRoamingAnimal, openFarm, pointAtRoamingAnimal } from '#e2e/support/farm.ts'
import {
  farmFixture,
  establishFarm,
  record,
  objects,
  animalIds,
  fishIds,
} from '#e2e/support/farm-fixture.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test('guard dog upgrades, all decorations and collection rewards survive reload', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  await signInAs(page, 'heidi')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Heidi')
  try {
    await fixture.update((state) => {
      establishFarm(state)
      state.level = 100
      state.coins = 5_000_000
    })
    const farm = page.getByRole('region', { name: 'Farm', exact: true })
    await expect(farm.getByLabel('Coins: 5000000', { exact: true })).toBeVisible()
    await farm.getByRole('button', { name: 'Guard dog', exact: true }).click()
    const dog = farm.getByRole('dialog', { name: 'Guard dog', exact: true })
    for (const breed of ['shiba', 'spotted', 'husky']) {
      await dog
        .locator(`[data-breed="${breed}"]`)
        .getByRole('button', { name: /^Adopt · .*🪙$/ })
        .click()
      await expect.poll(async () => record((await fixture.read()).dog).breed).toBe(breed)
    }
    await dog.getByRole('button', { name: /^Feed · .*coins$/ }).click()
    await expect(dog).toContainText('Guarding')
    await dog.getByRole('button', { name: 'Close', exact: true }).click()
    await farm.getByRole('button', { name: 'Farm decorations', exact: true }).click()
    const decorations = farm.getByRole('dialog', { name: 'Farm decorations', exact: true })
    for (let index = 0; index < 10; index++) {
      await decorations.getByRole('button', { name: 'Add to garden', exact: true }).first().click()
      await expect(decorations.getByRole('button', { name: 'Placed', exact: true })).toHaveCount(
        index + 1,
      )
    }
    await expect(decorations).toContainText('Harvest experience bonus: +50%')
    await decorations.getByRole('button', { name: 'Close', exact: true }).click()
    const placed = farm.locator('.farm-world-decoration')
    await expect(placed).toHaveCount(10)
    const windmillHub = () =>
      farm.locator('.farm-decor-sails > img').evaluate((sails) => {
        const stage = sails.closest('.farm-decor-stage')!.getBoundingClientRect()
        const rotor = sails.getBoundingClientRect()
        return {
          x: (rotor.left + rotor.width / 2 - stage.left) / stage.width,
          y: (rotor.top + rotor.height / 2 - stage.top) / stage.height,
        }
      })
    const expectedHub = { x: expect.closeTo(0.447, 2), y: expect.closeTo(0.412, 2) }
    const effectCounts = (): Promise<number[]> =>
      placed.evaluateAll((nodes) =>
        nodes.map((node) => node.getAnimations({ subtree: true }).length),
      )
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect.poll(async () => Math.min(...(await effectCounts()))).toBeGreaterThan(4)
    expect(await windmillHub()).toEqual(expectedHub)
    expect(
      await placed
        .locator('.farm-decor-stage')
        .evaluateAll((nodes) =>
          nodes.every((node) => getComputedStyle(node).pointerEvents === 'none'),
        ),
    ).toBe(true)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect.poll(async () => Math.max(...(await effectCounts()))).toBe(0)
    expect(await windmillHub()).toEqual(expectedHub)
    await page.emulateMedia({ reducedMotion: null })
    await fixture.update((state) =>
      Object.assign(record(state.production), {
        cropBook: 2 ** 36 - 1,
        animalBook: 2 ** 24 - 1,
        recipeBook: 2 ** 33 - 1,
        fishBook: 2 ** 16 - 1,
      }),
    )
    const before = (await fixture.read()).coins as number
    await farm.getByRole('button', { name: 'Menu', exact: true }).click()
    await farm.getByRole('button', { name: 'Collection book', exact: true }).click()
    const book = farm.getByRole('dialog', { name: 'Collection book', exact: true })
    for (const category of ['Crops', 'Animals', 'Fish', 'Recipes']) {
      await book.getByRole('button', { name: category, exact: true }).click()
      await book.getByRole('button', { name: 'Claim collection reward', exact: true }).click()
      await expect(
        book.getByRole('button', { name: 'Collection reward claimed', exact: true }),
      ).toBeDisabled()
    }
    await expect.poll(async () => (await fixture.read()).coins).toBe(before + 4000)
    await page.reload()
    await openFarm(page)
    expect(record((await fixture.read()).dog).breed).toBe('husky')
    expect(record((await fixture.read()).production).bookRewards).toBe(15)
    expect(record((await fixture.read()).production).decorations).toHaveLength(10)
  } finally {
    await page.close()
    await fixture.restore()
  }
})

test('pasture adopts all twelve species, upgrades both enclosures, uses farm fodder and clears hazards', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000)
  await signInAs(page, 'heidi')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Heidi')
  try {
    await fixture.update(establishFarm)
    const farm = page.getByRole('region', { name: 'Farm', exact: true })
    await expect(farm.getByLabel('Coins: 1000000', { exact: true })).toBeVisible()
    await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
    for (const enclosure of ['pen', 'nest']) {
      await farm.locator(`.farm-enclosure-${enclosure}`).click()
      const panel = farm.getByRole('dialog', {
        name: enclosure === 'pen' ? 'Pen' : 'Nest',
        exact: true,
      })
      for (let tier = 0; tier < 2; tier++) {
        await panel.getByRole('button', { name: /^Upgrade / }).click()
        await expect
          .poll(async () => record((await fixture.read()).production)[`${enclosure}Level`])
          .toBe(tier + 2)
      }
      for (const id of animalIds.slice(
        enclosure === 'nest' ? 0 : 6,
        enclosure === 'nest' ? 6 : 12,
      )) {
        await panel.locator(`[data-species="${id}"]`).locator('.farm-market-select').click()
        await panel
          .getByRole('alertdialog')
          .getByRole('button', { name: 'Buy', exact: true })
          .click()
        await expect(farm.locator(`.farm-world-animal[data-species="${id}"]`)).toHaveCount(1)
      }
      await panel.getByRole('button', { name: 'Close', exact: true }).click()
    }
    await expect(farm.locator('.farm-world-animal[data-species]')).toHaveCount(12)
    await farm.getByRole('button', { name: 'Farm cat', exact: true }).click()
    const cat = farm.getByRole('dialog', { name: 'Farm cat care', exact: true })
    await cat.getByRole('button', { name: /^Adopt cat/ }).click()
    await cat.getByRole('button', { name: 'Pet cat', exact: true }).click()
    await cat.getByRole('button', { name: 'Close', exact: true }).click()
    await farm.locator('.farm-trough').click()
    const trough = farm.getByRole('dialog', { name: 'Add fodder', exact: true })
    await trough.getByRole('button', { name: 'Transfer 50 farm fodder', exact: true }).click()
    await expect.poll(async () => record((await fixture.read()).barn).fodder).toBe(50)
    await expect(trough).toContainText('Trough · 90/1,000')
    await trough.getByRole('button', { name: 'Close', exact: true }).click()
    await fixture.update((state) => {
      const stock = record(state.production)
      stock.poopClearedAt = Date.now() - 3_600_000
      stock.mosquitoClearedAt = Date.now() - 3_600_000
      stock.animals = objects(stock.animals).map((animal) => ({
        ...animal,
        placedAt: Date.now() - 3_600_000,
        cyclesDone: 1,
        readyBatches: 1,
      }))
    })
    await farm.locator('.farm-scene-rail summary').click()
    await farm
      .locator('.farm-scene-rail')
      .getByRole('button', { name: 'Swat mosquito', exact: true })
      .click()
    await farm.locator('.farm-scene-rail summary').click()
    await farm
      .locator('.farm-scene-rail')
      .getByRole('button', { name: 'Sweep poop', exact: true })
      .click()
    await expect.poll(async () => record((await fixture.read()).production).poop).toBe(101)
    await clickRoamingAnimal(farm.locator('.farm-world-animal[data-species="cow"]'))
    const cow = farm.getByRole('dialog', { name: 'Dairy cow', exact: true })
    await cow.getByRole('button', { name: 'Collect produce', exact: true }).click()
    await expect.poll(async () => record((await fixture.read()).production).milk).toBe(102)
    await expect(cow).toBeHidden()
    await expect(farm.locator('.farm-pasture-action-effect')).toHaveCount(0)
    const pig = farm.locator('.farm-world-animal[data-species="pig"]')
    await expect(pig).toHaveAttribute('data-draggable', 'true')
    await pointAtRoamingAnimal(pig)
    await pig.dragTo(farm.locator('.farm-enclosure-nest'))
    await expect(pig).toHaveAttribute('data-ready', 'true')
    await expect(farm.getByRole('dialog')).toHaveCount(0)
    await pointAtRoamingAnimal(pig)
    await pig.dragTo(farm.locator('.farm-enclosure-pen'))
    await expect(pig).toHaveAttribute('data-ready', 'false')
    await expect(farm.locator('[data-drag-home]')).toHaveCount(0)
    await fixture.update((state) => {
      const stock = record(state.production)
      const cow = objects(stock.animals).find((animal) => animal.species === 'cow')!
      cow.cyclesDone = 5
      cow.readyBatches = 0
    })
    await clickRoamingAnimal(farm.locator('.farm-world-animal[data-species="cow"]'))
    await cow.getByRole('button', { name: 'Whole harvest', exact: true }).click()
    await expect(farm.locator('.farm-world-animal[data-species="cow"]')).toHaveCount(0)
    await page.reload()
    await openFarm(page)
    await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
    await expect(farm.locator('.farm-world-animal[data-species]')).toHaveCount(11)
    await expect(farm.locator('.farm-pasture-cat')).toHaveAttribute('data-owned', 'true')
  } finally {
    await page.close()
    await fixture.restore()
  }
})

test('six machines craft all 21 recipes, persist countdowns and fulfil a hot order', async ({
  page,
  request,
}) => {
  test.setTimeout(240_000)
  await signInAs(page, 'heidi')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Heidi')
  try {
    const aquatics = [
      'carp-soup',
      'koi-bowl',
      'grilled-trout',
      'smoked-catfish',
      'reef-tank',
      'seafood-rice',
      'dragon-tank',
    ]
    await fixture.update((state) => {
      establishFarm(state)
      const stock = record(state.production)
      for (const id of ['goldfish', 'discus', 'catfish', 'clownfish', 'seahorse', 'manta']) {
        record(stock.fish)[id] = 100
      }
      for (const id of [...aquatics, 'seahorse-lantern', 'manta-platter']) {
        record(stock.products)[id] = 100
      }
    })
    const farm = page.getByRole('region', { name: 'Farm', exact: true })
    await expect(farm.getByLabel('Coins: 1000000', { exact: true })).toBeVisible()
    await farm.getByRole('button', { name: 'Workshop', exact: true }).click()
    await farm
      .locator('.farm-scene-rail')
      .getByRole('button', { name: 'Unlock next machine', exact: true })
      .click()
    const upgrade = farm.getByRole('dialog', { name: 'Unlock next machine', exact: true })
    for (let slots = 1; slots <= 6; slots++) {
      await upgrade.getByRole('button', { name: 'Unlock next machine', exact: true }).click()
      await expect.poll(async () => record((await fixture.read()).production).workshop).toBe(slots)
    }
    await upgrade.getByRole('button', { name: 'Close', exact: true }).click()
    const recipes = [
      ['craft-fert-normal', 'Items'],
      ['craft-dog-food', 'Items'],
      ['craft-fert-fast', 'Items'],
      ['craft-fert-instant', 'Items'],
      ['seed-crystal-berry', 'Seeds'],
      ['seed-starfruit', 'Seeds'],
      ['seed-golden-lotus', 'Seeds'],
      ['cream', 'Goods'],
      ['jam', 'Goods'],
      ['bouquet', 'Goods'],
      ['cheese-cake', 'Goods'],
      ['knit-scarf', 'Goods'],
      ['truffle-pasta', 'Goods'],
      ['royal-feast', 'Goods'],
      ...aquatics.map((id) => [id, 'Aquatics'] as const),
    ] as const
    for (let offset = 0; offset < recipes.length; offset += 6) {
      const batch = recipes.slice(offset, offset + 6)
      for (const [slot, [id, tab]] of batch.entries()) {
        await farm.locator(`.farm-world-machine[data-machine="${slot}"]`).click()
        const machine = farm.getByRole('dialog', { name: `Machine ${slot + 1}`, exact: true })
        await machine.getByRole('button', { name: tab, exact: true }).click()
        await machine.locator(`[data-recipe="${id}"]`).click()
        await machine.getByRole('button', { name: /^Make / }).click()
        await expect(
          machine.getByRole('button', { name: 'Collect product', exact: true }),
        ).toBeDisabled()
        await machine.getByRole('button', { name: 'Close', exact: true }).click()
      }
      await expect(farm.locator('.farm-world-machine[data-state="running"]')).toHaveCount(
        batch.length,
      )
      if (offset === 0) {
        await farm.locator('.farm-world-machine[data-machine="0"]').click()
        const progress = farm
          .getByRole('dialog', { name: 'Machine 1', exact: true })
          .getByRole('status')
        const before = await progress.innerText()
        await expect(progress).not.toHaveText(before, { timeout: 4000 })
        await page.reload()
        await openFarm(page)
        await farm.getByRole('button', { name: 'Workshop', exact: true }).click()
        await expect(farm.locator('.farm-world-machine[data-state="running"]')).toHaveCount(6)
      }
      await fixture.update((state) => {
        const stock = record(state.production)
        stock.machines = objects(stock.machines).map((job) => ({
          ...job,
          readyAt: Date.now() - 1000,
        }))
      })
      for (const slot of batch.keys()) {
        await farm.locator(`.farm-world-machine[data-machine="${slot}"]`).click()
        const machine = farm.getByRole('dialog', { name: `Machine ${slot + 1}`, exact: true })
        await machine.getByRole('button', { name: 'Collect product', exact: true }).click()
        await expect(machine.locator('.farm-recipe-choice')).toHaveCount(4)
        await machine.getByRole('button', { name: 'Close', exact: true }).click()
      }
    }
    const state = await fixture.read()
    expect(record(state.production).recipeBook).toBe(2 ** 21 - 1)
    for (const id of aquatics) expect(record(record(state.production).products)[id]).toBe(101)
    expect(record(state.items).fertilizerNormal).toBe(1)
    expect(record(state.seeds)['crystal-berry']).toBe(11)
    expect(record(state.production).poop).toBe(91)
    await farm.locator('.farm-orders-toggle').click()
    const orders = farm.getByRole('dialog', { name: 'Hot orders', exact: true })
    await expect(orders.locator('.farm-order')).toHaveCount(3)
    await orders.getByRole('button', { name: 'Deliver order', exact: true }).first().click()
    await expect(orders).toContainText('1/10 orders today')
    await orders.getByRole('button', { name: 'Refresh order', exact: true }).first().click()
    await expect(orders).toContainText('Refresh in')
  } finally {
    await page.close()
    await fixture.restore()
  }
})

test('pond upgrades, six simultaneous fish, batch farming and daily rewards persist', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  await signInAs(page, 'heidi')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Heidi')
  try {
    await fixture.update(establishFarm)
    const farm = page.getByRole('region', { name: 'Farm', exact: true })
    await expect(farm.getByLabel('Coins: 1000000', { exact: true })).toBeVisible()
    await farm.getByRole('button', { name: 'Fishing pond', exact: true }).click()
    const pond = farm.getByRole('dialog', { name: 'Fishing pond', exact: true })
    const pondTab = (name: string) =>
      pond
        .getByRole('group', { name: 'Pond activities', exact: true })
        .getByRole('button', { name, exact: true })
    await pondTab('Upgrade pond').click()
    for (const count of [4, 6]) {
      await pond.locator('.farm-pond-upgrade button').click()
      await expect(pond).toContainText(`0 / ${count} stocked`)
    }
    const swimmers = pond.locator('.farm-pond-swimmer')
    for (const [slot, id] of fishIds.entries()) {
      await pondTab('Fish nursery').click()
      await pond
        .locator(`[data-fish="${id}"]`)
        .getByRole('button', { name: /^Stock / })
        .click()
      await pond
        .getByRole('alertdialog', { name: 'Confirm purchase', exact: true })
        .getByRole('button', { name: 'Buy', exact: true })
        .click()
      await expect(pond.locator('.farm-pond-swimmer[data-state="growing"]')).toHaveCount(slot + 1)
    }
    await fixture.update((state) => {
      const stock = record(state.production)
      stock.pondSlots = objects(stock.pondSlots).map((fish) => ({
        ...fish,
        placedAt: Date.now() - 3 * 86_400_000,
      }))
    })
    await expect(pond.locator('.farm-pond-swimmer[data-state="ready"]')).toHaveCount(6)
    for (const id of fishIds) {
      const fish = pond.locator(`.farm-pond-fish[data-fish="${id}"]`)
      await fish.focus()
      await fish.press('Enter')
      await expect(fish).toHaveCount(0)
    }
    await expect(swimmers).toHaveCount(0)
    await expect.poll(async () => record((await fixture.read()).production).fishBook).toBe(63)
    await pond.getByRole('button', { name: 'Close', exact: true }).click()
    await fixture.update((state) => {
      const plots = objects(state.plots)
      for (const plot of plots.slice(0, 3))
        Object.assign(plot, {
          cropId: 'radish',
          plantedAt: Date.now() - 600_000,
          withered: false,
          wateredAt: 0,
          sabotageWeeds: 1,
          sabotagePests: 1,
        })
      plots[1].plantedAt = Date.now() - 3_600_000
      plots[2].withered = true
    })
    await farm.getByRole('button', { name: 'Toolbox', exact: true }).click()
    const toolbox = farm.getByRole('dialog', { name: 'Tools', exact: true })
    await toolbox.getByRole('button', { name: 'Care for all', exact: true }).click()
    await expect(toolbox).toBeHidden()
    await expect.poll(async () => objects((await fixture.read()).plots)[0].sabotagePests).toBe(0)
    await farm.getByRole('button', { name: 'Harvest all', exact: true }).click()
    await expect.poll(async () => objects((await fixture.read()).plots)[1].withered).toBe(true)
    await farm.getByRole('button', { name: 'Toolbox', exact: true }).click()
    await toolbox.getByRole('button', { name: 'Clear withered plots', exact: true }).click()
    await expect(toolbox).toBeHidden()
    await expect.poll(async () => objects((await fixture.read()).plots)[2].cropId).toBe(null)
    await farm.getByRole('button', { name: 'Show or hide friends', exact: true }).click()
    await expect(
      farm.getByRole('button', { name: 'Show or hide friends', exact: true }),
    ).toHaveAttribute('aria-expanded', 'true')
    await farm.getByRole('button', { name: 'Menu', exact: true }).click()
    await farm.getByRole('button', { name: 'Daily rewards', exact: true }).click()
    const daily = farm.getByRole('dialog', { name: 'Daily rewards', exact: true })
    await expect(daily.locator('.farm-check-in-days li')).toHaveCount(7)
    await expect(daily.locator('.farm-daily-quest')).toHaveCount(3)
    await daily.getByRole('button', { name: 'Check in', exact: true }).click()
    await expect(
      daily.getByRole('button', { name: 'Checked in today', exact: true }),
    ).toBeDisabled()
    await page.reload()
    await openFarm(page)
    await farm.getByRole('button', { name: 'Menu', exact: true }).click()
    await farm.getByRole('button', { name: 'Daily rewards', exact: true }).click()
    await expect(
      daily.getByRole('button', { name: 'Checked in today', exact: true }),
    ).toBeDisabled()
  } finally {
    await page.close()
    await fixture.restore()
  }
})

test('global weather, mystery rat pinecone shop, giant charm and weight board survive reload', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  await signInAs(page, 'heidi')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Heidi')
  try {
    await fixture.update((state) => {
      establishFarm(state)
      const stock = record(state.production)
      stock.mutation = {
        pinecones: 20,
        catalysts: 0,
        giantCharms: 0,
        cropMutatedTotal: 0,
        variantCounts: {},
      }
    })
    const farm = page.getByRole('region', { name: 'Farm', exact: true })
    await expect(farm.locator('.farm-weather-overlay')).toHaveCSS('pointer-events', 'none')
    await farm.locator('.farm-weather-pill').click()
    const modal = farm.getByRole('dialog', { name: 'Weather & Rat', exact: true })
    await expect(modal.locator('.farm-weather-hero')).toBeVisible()
    await expect(modal.locator('.farm-forecast-item')).toHaveCount(3)

    await modal.getByRole('tab', { name: 'Rat Shop', exact: true }).click()
    await modal.locator('[data-offer="catalyst"]').getByRole('button').click()
    await expect
      .poll(async () => record(record((await fixture.read()).production).mutation).catalysts)
      .toBe(1)
    await modal.locator('[data-offer="giant-charm"]').getByRole('button').click()
    await expect
      .poll(async () => record(record((await fixture.read()).production).mutation).giantCharms)
      .toBe(1)
    await modal.getByRole('button', { name: 'Close', exact: true }).click()

    await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
    await farm.getByRole('button', { name: 'Animal market', exact: true }).click()
    const market = farm.getByRole('dialog', { name: 'Animal market', exact: true })
    await market.locator('[data-species="chicken"]').locator('.farm-market-select').click()
    await market.getByRole('alertdialog').getByRole('button', { name: 'Buy', exact: true }).click()
    await market.getByRole('button', { name: 'Close', exact: true }).click()

    const hen = farm.locator('.farm-world-animal[data-species="chicken"]')
    await expect(hen).toHaveCount(1)
    await clickRoamingAnimal(hen)
    await farm.getByRole('button', { name: /Use Giant Charm/ }).click()
    await expect(hen).toHaveAttribute('data-giant', 'true')
    await expect(hen.locator('.farm-giant-tag')).toBeVisible()

    await page.reload()
    await openFarm(page)
    await farm.locator('.farm-weather-pill').click()
    await modal.getByRole('tab', { name: 'Weight Board', exact: true }).click()
    await expect(modal.locator('.farm-weight-row')).toHaveCount(1)
    await expect(modal.locator('.farm-weight-row').first()).toContainText('Heidi')
  } finally {
    await page.close()
    await fixture.restore()
  }
})

test('sanctuary expedition, wishing tree, relic gallery and apiary survive reload', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  await signInAs(page, 'heidi')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Heidi')
  try {
    await fixture.update((state) => {
      establishFarm(state)
      const stock = record(state.production)
      stock.sanctuary = {
        gallery: {
          relics: {
            'aurora-heart': { stars: 2, duplicates: 1, foundAt: Date.now() },
          },
          showcase: [],
        },
      }
    })
    const farm = page.getByRole('region', { name: 'Farm', exact: true })
    await farm.locator('.farm-sanctuary-pill').click()
    const modal = farm.getByRole('dialog', { name: 'Farm Sanctuary', exact: true })
    await expect(modal).toBeVisible()

    await modal.getByRole('button', { name: 'Send expedition', exact: true }).click()
    await expect(
      modal.getByRole('button', { name: 'Claim expedition', exact: true }),
    ).toBeDisabled()
    await fixture.update((state) => {
      const sanctuary = record(record(state.production).sanctuary)
      const expedition = record(sanctuary.expedition)
      record(expedition.active).returnsAt = Date.now() - 1000
    })
    await modal.getByRole('button', { name: 'Claim expedition', exact: true }).click()
    await expect(modal.locator('.farm-sanctuary-list li')).toHaveCount(1)

    await modal.getByRole('tab', { name: 'Wishing Tree', exact: true }).click()
    await modal
      .locator('[data-wish-option="pinecone-bundle"]')
      .getByRole('button', { name: 'Make wish', exact: true })
      .click()
    await expect(modal.locator('[data-wish="pinecone-bundle"]')).toBeVisible()

    await modal.getByRole('tab', { name: 'Gallery', exact: true }).click()
    await modal
      .locator('[data-relic="aurora-heart"]')
      .getByRole('button', { name: 'Showcase', exact: true })
      .click()
    await expect(modal.locator('[data-pedestal="0"]')).toContainText('Aurora Heart')

    await modal.getByRole('tab', { name: 'Apiary', exact: true }).click()
    await modal.getByRole('button', { name: /^Build Apiary/ }).click()
    await expect(modal.locator('[data-apiary-level="1"]')).toBeVisible()
    await fixture.update((state) => {
      const apiary = record(record(record(state.production).sanctuary).apiary)
      apiary.lastCollectedAt = Date.now() - 5 * 3_600_000
    })
    await modal.getByRole('button', { name: 'Collect Honey', exact: true }).click()
    await expect
      .poll(
        async () =>
          record(record(record((await fixture.read()).production).sanctuary).apiary).honey,
      )
      .toBeGreaterThanOrEqual(2)

    await page.reload()
    await openFarm(page)
    await farm.locator('.farm-sanctuary-pill').click()
    await expect(modal.locator('.farm-sanctuary-list li')).toHaveCount(1)
    await modal.getByRole('tab', { name: 'Gallery', exact: true }).click()
    await expect(modal.locator('[data-pedestal="0"]')).toContainText('Aurora Heart')
    await modal.getByRole('tab', { name: 'Apiary', exact: true }).click()
    await expect(modal.locator('[data-apiary-level="1"]')).toBeVisible()
  } finally {
    await page.close()
    await fixture.restore()
  }
})

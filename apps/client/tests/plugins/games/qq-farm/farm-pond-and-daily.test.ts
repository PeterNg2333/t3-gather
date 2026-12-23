import { describe, expect, test } from 'vitest'
import { hasBit } from '@/plugins/games/qq-farm/model/bitmask.helper.ts'
import { PLOT_GRID, GUARD_DOG_CATALOG } from '@/plugins/games/qq-farm/model/constants.ts'
import {
  LAND_EXPANSION_TABLE,
  SOIL_CATALOG,
  SOIL_TIER_ORDER,
} from '@/plugins/games/qq-farm/model/land.catalog.ts'
import { POND_CATALOG, FISH_IDS } from '@/plugins/games/qq-farm/model/pond.catalog.ts'
import { CROP_CATALOG, CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { computeReadyAt, evaluatePlot } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { ANIMAL_CATALOG } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { WORKSHOP_RECIPES } from '@/plugins/games/qq-farm/model/workshop.catalog.ts'
import {
  DECORATION_CATALOG,
  DECORATION_IDS,
} from '@/plugins/games/qq-farm/model/decorations.catalog.ts'
import { rollsDogCatch } from '@/plugins/games/qq-farm/model/guard-dog.helper.ts'
import { CHECK_IN_REWARDS } from '@/plugins/games/qq-farm/model/daily.catalog.ts'
import { orderFor } from '@/plugins/games/qq-farm/model/orders.helper.ts'
import { setByproduct } from '@/plugins/games/qq-farm/model/production.helper.ts'
import { applyFarmTransition } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import { establishedRoom, act, stockOf, dave } from './farm-overhaul.fixture.ts'
import { alice, bob, carol, BASE_TIME } from './farm.fixture.ts'

describe('pond lifecycles and stocking by total capacity', () => {
  test.each([0, -1, 1.5, 3, NaN, Infinity])(
    'refuses an invalid batch of %s without spending coins',
    (quantity) => {
      const room = establishedRoom()
      const before = structuredClone(room)
      expect(() => act(room, { type: 'plant-fry', fishId: 'carp', quantity })).toThrow()
      expect(room).toEqual(before)
    },
  )
  test('fills gaps, charges once, rejects a stale purchase and harvests only mature fish of the chosen species', () => {
    const room = establishedRoom()
    room.players.alice.level = 5
    let next = act(room, { type: 'upgrade-pond' })
    next = act(next, { type: 'plant-fry', fishId: 'goldfish', slot: 1 })
    const before = next.players.alice.coins
    const action = { type: 'plant-fry', fishId: 'carp', quantity: 2 } as const
    const stocked = act(next, action)
    expect(act(next, action)).toEqual(stocked)
    expect(stocked.players.alice.coins).toBe(before - 2 * POND_CATALOG.carp.fryCost)
    expect(() => act(stocked, action)).toThrow()
    next = act(stocked, { ...action, quantity: 1 }, BASE_TIME + 10)
    expect(stockOf(next).pondSlots.map((item) => item.slot)).toEqual([1, 0, 2, 3])
    const ready = BASE_TIME + POND_CATALOG.carp.growMs
    next = act(next, { type: 'steal-fish', ownerId: alice.uid, slot: 0 }, ready, bob)
    next = act(next, { type: 'harvest-fish', fishId: 'carp' }, ready)
    expect(stockOf(next).fish.carp).toBe(7)
    expect(stockOf(next).pondSlots.map((item) => item.slot)).toEqual([1, 3])
    expect(() => act(next, { type: 'harvest-fish', fishId: 'carp' }, ready)).toThrow()
  })
  test('requires the full batch price upfront', () => {
    const room = establishedRoom()
    room.players.alice.coins = POND_CATALOG.carp.fryCost * 2 - 1
    expect(() => act(room, { type: 'plant-fry', quantity: 2, fishId: 'carp' })).toThrow(/coins/)
    expect(stockOf(room).pondSlots).toEqual([])
  })
  test.for(FISH_IDS)('%s can be raised, harvested and sold at positive profit', (fishId) => {
    let room = establishedRoom()
    room = act(room, { type: 'upgrade-pond' })
    room = act(room, { type: 'upgrade-pond' })
    const before = room.players.alice.coins
    const original = structuredClone(room)
    room = act(room, { type: 'plant-fry', slot: 5, fishId })
    expect(act(original, { type: 'plant-fry', slot: 5, fishId })).toEqual(room)
    expect(() =>
      act(room, { type: 'harvest-fish', slot: 5 }, BASE_TIME + POND_CATALOG[fishId].growMs - 1),
    ).toThrow(/ready/)
    room = act(room, { type: 'harvest-fish', slot: 5 }, BASE_TIME + POND_CATALOG[fishId].growMs)
    expect(stockOf(room).fish[fishId]).toBe(4)
    expect(hasBit(stockOf(room).fishBook, FISH_IDS.indexOf(fishId))).toBe(true)
    room = act(room, { type: 'sell-fish', fishId })
    expect(room.players.alice.coins).toBe(
      before - POND_CATALOG[fishId].fryCost + 4 * POND_CATALOG[fishId].sellPrice,
    )
    expect(room.players.alice.coins).toBeGreaterThan(before)
    expect(() =>
      act(room, { type: 'harvest-fish', slot: 5 }, BASE_TIME + POND_CATALOG[fishId].growMs),
    ).toThrow(/ready/)
  })
  test.for(FISH_IDS)(
    '%s supports one scoop per visitor and keeps two fish for its owner',
    (fishId) => {
      let room = act(establishedRoom(), { type: 'plant-fry', slot: 0, fishId })
      const ready = BASE_TIME + POND_CATALOG[fishId].growMs
      expect(() =>
        act(room, { type: 'steal-fish', ownerId: alice.uid, slot: 0 }, ready - 1, bob),
      ).toThrow(/ready/)
      room = act(room, { type: 'steal-fish', ownerId: alice.uid, slot: 0 }, ready, bob)
      expect(() =>
        act(room, { type: 'steal-fish', ownerId: alice.uid, slot: 0 }, ready, bob),
      ).toThrow(/visited/)
      room = act(room, { type: 'steal-fish', ownerId: alice.uid, slot: 0 }, ready, carol)
      expect(() =>
        act(room, { type: 'steal-fish', ownerId: alice.uid, slot: 0 }, ready, dave),
      ).toThrow(/reserved/)
      room = act(room, { type: 'harvest-fish', slot: 0 }, ready)
      expect(stockOf(room).fish[fishId]).toBe(2)
      expect(stockOf(room, bob.uid).fish[fishId]).toBe(1)
      expect(stockOf(room, carol.uid).fish[fishId]).toBe(1)
    },
  )
  test('pond level, slot, stock and permission failures preserve the input', () => {
    let room = establishedRoom()
    const before = structuredClone(room)
    for (const slot of [-1, 2, 0.5, NaN])
      expect(() => act(room, { type: 'plant-fry', slot, fishId: 'carp' })).toThrow(/slot/)
    expect(() => act(room, { type: 'steal-fish', ownerId: alice.uid, slot: 0 })).toThrow(/own/)
    expect(room).toEqual(before)
    room.players.alice.level = 1
    expect(() => act(room, { type: 'upgrade-pond' })).toThrow(/unlocked/)
    room = establishedRoom()
    room = act(room, { type: 'plant-fry', slot: 0, fishId: 'carp' })
    stockOf(room).fish.carp = 999
    const full = structuredClone(room)
    expect(() =>
      act(room, { type: 'harvest-fish', slot: 0 }, BASE_TIME + POND_CATALOG.carp.growMs),
    ).toThrow(/full/)
    expect(room).toEqual(full)
  })
})
describe('all crops and atomic batch farming', () => {
  test.for(CROP_IDS)('%s completes every season through harvest-all and plow-all', (cropId) => {
    let room = establishedRoom()
    const crop = CROP_CATALOG[cropId]
    room.players.alice.seeds[cropId] = 1
    room.players.alice.plots[0].soil = crop.minSoil
    room = act(room, { type: 'plant', cropId, plotIndex: 0 })
    const initial = room.players.alice.barn[cropId]
    let now = BASE_TIME
    for (let season = 0; season < crop.seasons; season++) {
      now = computeReadyAt(room.players.alice.plots[0]) + 1
      const original = structuredClone(room)
      room = act(room, { type: 'harvest-all' }, now)
      expect(act(original, { type: 'harvest-all' }, now)).toEqual(room)
      expect(room.players.alice.plots[0].season).toBe(season < crop.seasons - 1 ? season + 2 : 0)
    }
    expect(room.players.alice.barn[cropId]).toBeGreaterThan(initial)
    expect(hasBit(stockOf(room).cropBook, CROP_IDS.indexOf(cropId))).toBe(true)
    room = act(room, { type: 'plow-all' }, now)
    expect(room.players.alice.plots[0].cropId).toBeNull()
    expect(room.players.alice.plots[0].withered).toBe(false)
    if (cropId === 'fodder') {
      const before = room.players.alice.barn.fodder
      room = act(room, { type: 'add-fodder', quantity: 12, source: 'barn' }, now)
      expect(room.players.alice.barn.fodder).toBe(before - 12)
      expect(stockOf(room).fodder).toBe(12)
    }
  })
  test('care-all clears each hazard and honors visitor help rewards and the daily cap', () => {
    let room = establishedRoom()
    room = act(room, { type: 'plant', cropId: 'radish', plotIndex: 0 })
    room.players.alice.plots[0].sabotageWeeds = 3
    room.players.alice.plots[0].sabotagePests = 3
    const now = BASE_TIME + 250000
    room = act(room, { type: 'care-all', ownerId: alice.uid }, now, bob)
    const conditions = evaluatePlot(room.players.alice.plots[0], now)
    expect(conditions).toMatchObject({ dry: false, weeds: 0, pests: 0 })
    expect(room.players.bob.dailyHelps.count).toBeGreaterThanOrEqual(6)
    expect(stockOf(room, bob.uid).dailyQuests!.helped).toBe(1)
    room.players.bob.dailyHelps.count = 150
    room.players.alice.plots[0].sabotageWeeds = 1
    const before = room.players.bob.coins
    room = act(room, { type: 'care-all', ownerId: alice.uid }, now, bob)
    expect(room.players.bob.coins).toBe(before)
  })
  test('batch failure rolls back every plot and empty batches cannot award XP', () => {
    let room = establishedRoom()
    expect(() => act(room, { type: 'harvest-all' })).toThrow(/No mature/)
    expect(() => act(room, { type: 'plow-all' })).toThrow(/No withered/)
    expect(() => act(room, { type: 'care-all', ownerId: alice.uid })).toThrow(/No farm care/)
    for (let plotIndex = 0; plotIndex < 2; plotIndex++)
      room = act(room, { type: 'plant', cropId: 'radish', plotIndex })
    room.players.alice.barn.radish = Number.MAX_SAFE_INTEGER
    const before = structuredClone(room)
    expect(() =>
      act(room, { type: 'harvest-all' }, BASE_TIME + CROP_CATALOG.radish.growthSeconds * 1000 + 1),
    ).toThrow(/corrupt/)
    expect(room).toEqual(before)
  })
  test('soil upgrades enforce their fixed land and previous-tier prerequisites', () => {
    let room = establishedRoom()
    expect(() => act(room, { type: 'upgrade-soil', plotIndex: 0 })).toThrow(/required/)
    for (const plot of room.players.alice.plots.slice(0, 12)) plot.unlocked = true
    room = act(room, { type: 'upgrade-soil', plotIndex: 0 })
    expect(() => act(room, { type: 'upgrade-soil', plotIndex: 0 })).toThrow(/required/)
    for (const plot of room.players.alice.plots.slice(0, 18)) plot.unlocked = true
    room = act(room, { type: 'upgrade-soil', plotIndex: 0 })
    expect(() => act(room, { type: 'upgrade-soil', plotIndex: 0 })).toThrow(/required/)
    for (const plot of room.players.alice.plots.slice(0, 12)) plot.soil = 'black'
    room = act(room, { type: 'upgrade-soil', plotIndex: 0 })
    expect(room.players.alice.plots[0].soil).toBe('gold')
    expect(() => act(room, { type: 'upgrade-soil', plotIndex: 0 })).toThrow(/required/)
    for (const plot of room.players.alice.plots.slice(0, 21)) plot.unlocked = true
    for (const plot of room.players.alice.plots.slice(0, 12)) plot.soil = 'gold'
    expect(() => act(room, { type: 'upgrade-soil', plotIndex: 0 })).toThrow(/required/)
    room.players.alice.plots[21].unlocked = true
    room = act(room, { type: 'upgrade-soil', plotIndex: 0 })
    expect(room.players.alice.plots[0].soil).toBe('amethyst')
    expect(() => act(room, { type: 'upgrade-soil', plotIndex: 0 })).toThrow(/required/)
    for (const plot of room.players.alice.plots.slice(0, 12)) plot.soil = 'amethyst'
    expect(() => act(room, { type: 'upgrade-soil', plotIndex: 0 })).toThrow(/required/)
    for (const plot of room.players.alice.plots) plot.unlocked = true
    room = act(room, { type: 'upgrade-soil', plotIndex: 0 })
    expect(room.players.alice.plots[0].soil).toBe('sapphire')
    expect(() => act(room, { type: 'upgrade-soil', plotIndex: 0 })).toThrow(/maximum Sapphire Soil/)
  })
  test('every soil tier and crop is unlockable at or before its listed unlock level', () => {
    const maxPlotsUnlockableAt = (level: number) =>
      PLOT_GRID.initialUnlockedPlots +
      LAND_EXPANSION_TABLE.filter((entry) => entry.unlockLevel <= level).length
    for (const tier of SOIL_TIER_ORDER) {
      const spec = SOIL_CATALOG[tier]
      expect(maxPlotsUnlockableAt(spec.unlockLevel)).toBeGreaterThanOrEqual(
        spec.requiredUnlockedPlots,
      )
      if (spec.requiredMinSoil) {
        expect(SOIL_CATALOG[spec.requiredMinSoil].unlockLevel).toBeLessThanOrEqual(spec.unlockLevel)
      }
    }
    for (const cropId of CROP_IDS) {
      const crop = CROP_CATALOG[cropId]
      if (crop.minSoil !== 'ordinary') {
        expect(SOIL_CATALOG[crop.minSoil].unlockLevel).toBeLessThanOrEqual(crop.unlockLevel)
      }
    }
    let room = establishedRoom()
    room.players.alice.level = SOIL_CATALOG.amethyst.unlockLevel
    room.players.alice.coins = SOIL_CATALOG.amethyst.upgradeCost
    for (const plot of room.players.alice.plots.slice(0, 22)) plot.unlocked = true
    for (const plot of room.players.alice.plots.slice(0, 12)) plot.soil = 'gold'
    room = act(room, { type: 'upgrade-soil', plotIndex: 0 })
    expect(room.players.alice.plots[0].soil).toBe('amethyst')
  })
})
describe('guard dog penalties and decorations', () => {
  test.for(['shiba', 'spotted', 'dachshund', 'husky'] as const)(
    '%s catches proportionally and never makes a thief balance negative',
    (breed) => {
      let room = establishedRoom()
      room = act(room, { type: 'adopt-dog', breed })
      room.players.alice.plots[0].soil = 'gold'
      room = act(room, { type: 'plant', cropId: 'ginseng', plotIndex: 0 })
      const plot = room.players.alice.plots[0]
      let now = computeReadyAt(plot) + 1
      room.players.alice.dog.fedUntil = now + 3_600_000
      while (!rollsDogCatch(alice.uid, bob.uid, plot, room.players.alice.dog, now)) now++
      for (const balance of [0, 3, 1000]) {
        const original = structuredClone(room)
        original.players.bob.coins = balance
        const before = original.players.alice.coins
        const result = applyFarmTransition(
          original,
          { type: 'steal', ownerId: alice.uid, plotIndex: 0 },
          { player: bob, now },
        )
        const offer = GUARD_DOG_CATALOG[breed]
        const penalty = Math.min(
          balance,
          Math.max(offer.minimumBite, CROP_CATALOG.ginseng.sellPrice * offer.biteMultiplier),
        )
        expect(result.feedback.bittenByDog).toBe(true)
        expect(result.state.players.bob.coins).toBe(balance - penalty)
        expect(result.state.players.alice.coins).toBe(before + penalty)
        expect(result.state.players.bob.barn.ginseng).toBe(0)
        expect(original.players.bob.coins).toBe(balance)
      }
    },
  )
  test('all ten decorations award buy XP once and cap actual harvest bonuses at 50 percent', () => {
    let room = establishedRoom()
    room.players.alice.level = 150
    for (const decorationId of DECORATION_IDS) {
      const before = room.players.alice.xp
      room = act(room, { type: 'buy-decoration', decorationId })
      expect(room.players.alice.xp).toBe(before + DECORATION_CATALOG[decorationId].buyXp)
      expect(() => act(room, { type: 'buy-decoration', decorationId })).toThrow(/already/)
    }
    room = act(room, { type: 'plant', cropId: 'radish', plotIndex: 0 })
    const before = room.players.alice.xp
    room = act(
      room,
      { type: 'harvest-all' },
      BASE_TIME + CROP_CATALOG.radish.growthSeconds * 1000 + 1,
    )
    expect(room.players.alice.xp - before).toBe(Math.round(CROP_CATALOG.radish.harvestXp * 1.5))
  })
})
describe('daily progression and rolling check-in', () => {
  test('all seven rewards pay once, day eight rolls over and a missed day resets the streak', () => {
    let room = establishedRoom()
    for (let index = 0; index < 8; index++) {
      const reward = CHECK_IN_REWARDS[index % 7]
      const before = structuredClone(room)
      const now = BASE_TIME + index * 86400000
      room = act(room, { type: 'check-in' }, now)
      expect(act(before, { type: 'check-in' }, now)).toEqual(room)
      expect(stockOf(room).checkIn!.streak).toBe((index % 7) + 1)
      expect(room.players.alice.coins - before.players.alice.coins).toBe(reward.coins ?? 0)
      expect(stockOf(room).fodder - stockOf(before).fodder).toBe(reward.fodder ?? 0)
      for (const [key, count] of Object.entries(reward.items ?? {}))
        expect(
          room.players.alice.items[key as keyof typeof room.players.alice.items] -
            before.players.alice.items[key as keyof typeof room.players.alice.items],
        ).toBe(count)
      expect(() => act(room, { type: 'check-in' }, now)).toThrow(/Already/)
    }
    room = act(room, { type: 'check-in' }, BASE_TIME + 10 * 86400000)
    expect(stockOf(room).checkIn!.streak).toBe(1)
  })
  test('harvesting six crops unlocks its quest once and counters reset on the next day', () => {
    let room = establishedRoom()
    room.players.alice.seeds.radish = 6
    for (let plotIndex = 0; plotIndex < 6; plotIndex++)
      room = act(room, { type: 'plant', cropId: 'radish', plotIndex })
    room = act(
      room,
      { type: 'harvest-all' },
      BASE_TIME + CROP_CATALOG.radish.growthSeconds * 1000 + 1,
    )
    const before = room.players.alice.coins
    room = act(
      room,
      { type: 'claim-daily-quest', questId: 'harvest' },
      BASE_TIME + CROP_CATALOG.radish.growthSeconds * 1000 + 1,
    )
    expect(room.players.alice.coins - before).toBe(250)
    expect(() =>
      act(
        room,
        { type: 'claim-daily-quest', questId: 'harvest' },
        BASE_TIME + CROP_CATALOG.radish.growthSeconds * 1000 + 1,
      ),
    ).toThrow(/already/)
    expect(() =>
      act(room, { type: 'claim-daily-quest', questId: 'harvest' }, BASE_TIME + 86400000),
    ).toThrow(/not complete/)
  })
  test.for(['produce', 'hazards'] as const)('pasture quest accepts its %s alternative', (mode) => {
    let room = act(establishedRoom(), { type: 'buy-animal', species: 'chicken' })
    let now = BASE_TIME + 40 * 60000
    if (mode === 'produce') {
      room = act(room, { type: 'add-fodder', quantity: 4, source: 'barn' })
      now = BASE_TIME + ANIMAL_CATALOG.chicken.growMs + ANIMAL_CATALOG.chicken.cycleMs * 2
      room = act(room, { type: 'collect-all-pasture' }, now)
    } else {
      for (let i = 0; i < 2; i++)
        room = act(room, { type: 'swat-mosquito', ownerId: alice.uid }, BASE_TIME + 40 * 60000)
    }
    const before = room.players.alice.coins
    room = act(room, { type: 'claim-daily-quest', questId: 'pasture' }, now)
    expect(room.players.alice.coins - before).toBe(300)
  })
  test.for(['craft', 'order', 'friends'] as const)(
    'workshop quest accepts its %s alternative',
    (mode) => {
      let room = establishedRoom()
      let now = BASE_TIME
      if (mode === 'craft') {
        room = act(room, { type: 'upgrade-workshop' })
        setByproduct(stockOf(room), 'milk', 2)
        room = act(room, { type: 'start-machine', slot: 0, recipeId: 'cream' })
        now += WORKSHOP_RECIPES.cream.durationMs
        room = act(room, { type: 'collect-machine', slot: 0 }, now)
      } else if (mode === 'order') {
        const order = orderFor(room.players.alice, now, 0)
        for (const item of order.ingredients) {
          if (item.kind === 'crop') room.players.alice.barn[item.id] = item.quantity
          else if (item.kind === 'byproduct') setByproduct(stockOf(room), item.id, item.quantity)
          else if (item.kind === 'fish') stockOf(room).fish[item.id] = item.quantity
          else stockOf(room).products[item.id] = item.quantity
        }
        room = act(
          room,
          { type: 'complete-order', slot: 0, dayKey: order.dayKey, generation: order.generation },
          now,
        )
      } else {
        room = act(room, { type: 'help-fodder', ownerId: bob.uid })
        room = act(room, { type: 'help-fodder', ownerId: bob.uid })
        expect(stockOf(room).dailyQuests!.helped).toBe(1)
        room = act(room, { type: 'help-fodder', ownerId: carol.uid })
        room = act(room, { type: 'help-fodder', ownerId: dave.uid })
      }
      const before = room.players.alice.coins
      const normal = room.players.alice.items.fertilizerNormal
      room = act(room, { type: 'claim-daily-quest', questId: 'workshop' }, now)
      expect(room.players.alice.coins - before).toBe(400)
      expect(room.players.alice.items.fertilizerNormal).toBe(normal + 1)
    },
  )
  test('full reward storage and premature quest claims leave the save unchanged', () => {
    const room = establishedRoom()
    stockOf(room).fodder = 1000
    const before = structuredClone(room)
    expect(() => act(room, { type: 'check-in' })).toThrow(/fodder/)
    expect(() => act(room, { type: 'claim-daily-quest', questId: 'harvest' })).toThrow(
      /not complete/,
    )
    expect(room).toEqual(before)
  })
})

test('partial stock sales keep the balance and reject a stale quantity', () => {
  let room = establishedRoom()
  const stock = stockOf(room)
  stock.fish.carp = 5
  stock.products.cream = 5
  stock.poop = 5
  setByproduct(stock, 'milk', 5)
  const sales = [
    { type: 'sell-fish', fishId: 'carp', quantity: 3 },
    { type: 'sell-product', productId: 'cream', quantity: 3 },
    { type: 'sell-product', productId: 'milk', quantity: 3 },
    { type: 'sell-byproduct', byproductId: 'poop', quantity: 3 },
  ] as const
  for (const sale of sales) {
    room = act(room, sale)
    expect(() => act(room, sale)).toThrow(/quantity/)
  }
  const remaining = stockOf(room)
  expect([remaining.fish.carp, remaining.products.cream, remaining.milk, remaining.poop]).toEqual([
    2, 2, 2, 2,
  ])
})

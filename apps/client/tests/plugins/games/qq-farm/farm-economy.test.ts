import { describe, expect, test } from 'vitest'
import {
  FARM_TUNING,
  GUARD_DOG_CATALOG,
  GUARD_DOG_IDS,
} from '@/plugins/games/qq-farm/model/constants.ts'
import {
  CROP_CATALOG,
  CROP_IDS,
  LEGACY_CROP_IDS,
} from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { CHECK_IN_REWARDS, DAILY_QUESTS } from '@/plugins/games/qq-farm/model/daily.catalog.ts'
import {
  DECORATION_CATALOG,
  DECORATION_IDS,
  decorationXpBonus,
} from '@/plugins/games/qq-farm/model/decorations.catalog.ts'
import { xpForNextLevel } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import {
  LAND_EXPANSION_TABLE,
  SOIL_CATALOG,
  SOIL_TIER_ORDER,
} from '@/plugins/games/qq-farm/model/land.catalog.ts'
import {
  ANIMAL_CATALOG,
  ANIMAL_IDS,
  BYPRODUCT_IDS,
  CAT_SPEC,
  ENCLOSURE_UPGRADES,
  PASTURE_LIMITS,
} from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import {
  FISH_IDS,
  POND_CATALOG,
  POND_UPGRADES,
} from '@/plugins/games/qq-farm/model/pond.catalog.ts'
import {
  ORDER_CONFIG,
  RECIPE_IDS,
  WORKSHOP_RECIPES,
  WORKSHOP_UPGRADES,
} from '@/plugins/games/qq-farm/model/workshop.catalog.ts'
import { changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import {
  CROP_ROWS,
  ANIMAL_ROWS,
  FISH_ROWS,
  RECIPE_ROWS,
  DECORATION_ROWS,
  LAND_ROWS,
} from './farm-economy.fixture.ts'
import { alice, BASE_TIME, seedRoomWithPlayers } from './farm.fixture.ts'

describe('authoritative accelerated Basic economy', () => {
  test('preserves every legacy ID and provides every required catalog row exactly once', () => {
    expect(FARM_TUNING.difficultyRatio).toBe(0.5)
    for (const [ids, size] of [
      [CROP_IDS, 24],
      [LEGACY_CROP_IDS, 15],
      [ANIMAL_IDS, 12],
      [BYPRODUCT_IDS, 12],
      [RECIPE_IDS, 14],
      [FISH_IDS, 6],
      [GUARD_DOG_IDS, 3],
      [DECORATION_IDS, 6],
    ] as const) {
      expect(ids).toHaveLength(size)
      expect(new Set(ids).size).toBe(size)
    }
    expect(Object.keys(CROP_CATALOG).sort()).toEqual(CROP_ROWS.map((row) => row[0]).sort())
    expect(Object.keys(ANIMAL_CATALOG).sort()).toEqual(ANIMAL_ROWS.map((row) => row[0]).sort())
    expect(Object.keys(WORKSHOP_RECIPES).sort()).toEqual(RECIPE_ROWS.map((row) => row[0]).sort())
    expect(Object.keys(POND_CATALOG).sort()).toEqual(FISH_ROWS.map((row) => row[0]).sort())
  })
  test.for(CROP_ROWS)(
    '%s matches every crop table value',
    ([id, name, level, soil, seasons, minutes, cost, quantity, price, xp, source]) => {
      const crop = CROP_CATALOG[id]
      expect(crop).toMatchObject({
        id,
        name,
        unlockLevel: level,
        minSoil: soil,
        seasons,
        growthSeconds: minutes * 60,
        reMatureSeconds: seasons > 1 ? minutes * 60 : 0,
        seedCost: cost,
        baseYield: quantity,
        sellPrice: price,
        harvestXp: xp,
        source,
      })
      if (source === 'shop')
        expect(
          quantity * SOIL_CATALOG[soil].yieldMultiplier * seasons * price - cost,
        ).toBeGreaterThan(0)
    },
  )
  test('removes the radish coin inversion and strictly increases shop crop peaks by soil tier', () => {
    const rates = Object.values(CROP_CATALOG)
      .filter((crop) => crop.source === 'shop')
      .map((crop) => {
        const soil = SOIL_CATALOG[crop.minSoil]
        return {
          ...crop,
          rate:
            (crop.baseYield * soil.yieldMultiplier * crop.sellPrice * crop.seasons -
              crop.seedCost) /
            ((crop.growthSeconds / 60) * crop.seasons * soil.growthTimeMultiplier),
        }
      })
    expect(rates.find((crop) => crop.id === 'radish')!.rate).toBe(6)
    for (const crop of rates.filter((entry) => entry.unlockLevel >= 4))
      expect(crop.rate).toBeGreaterThan(6)
    const peaks = SOIL_TIER_ORDER.map((tier) =>
      Math.max(...rates.filter((crop) => crop.minSoil === tier).map((crop) => crop.rate)),
    )
    for (let index = 1; index < peaks.length; index++)
      expect(peaks[index]).toBeGreaterThan(peaks[index - 1])
    for (const [index, expected] of [17.4, 29.473684, 52.333333, 75.833333].entries())
      expect(peaks[index]).toBeCloseTo(expected, 4)
  })
  test('craft-only seeds cannot be bought or automatically planted for free', () => {
    for (const crop of Object.values(CROP_CATALOG).filter((entry) => entry.source === 'workshop')) {
      const room = seedRoomWithPlayers(alice)
      room.players.alice.level = 30
      room.players.alice.plots[0].soil = crop.minSoil
      const before = structuredClone(room)
      expect(() =>
        changeFarm(
          room,
          { type: 'buy-seed', cropId: crop.id, quantity: 1 },
          { player: alice, now: BASE_TIME },
        ),
      ).toThrow(/workshop/)
      expect(() =>
        changeFarm(
          room,
          { type: 'plant', cropId: crop.id, plotIndex: 0 },
          { player: alice, now: BASE_TIME },
        ),
      ).toThrow(/seeds/)
      expect(room).toEqual(before)
      room.players.alice.seeds[crop.id] = 1
      expect(
        changeFarm(
          room,
          { type: 'plant', cropId: crop.id, plotIndex: 0 },
          { player: alice, now: BASE_TIME },
        ).players.alice.seeds[crop.id],
      ).toBe(0)
    }
  })
  test.for(ANIMAL_ROWS)(
    '%s has the complete animal economy and positive lifetime returns',
    ([
      id,
      enclosure,
      name,
      level,
      cost,
      grow,
      cycle,
      cycles,
      fodder,
      byproduct,
      price,
      coins,
      xp,
    ]) => {
      expect(ANIMAL_CATALOG[id]).toEqual({
        id,
        enclosure,
        name,
        level,
        cost,
        growMs: grow * 60_000,
        cycleMs: cycle * 60_000,
        maxCycles: cycles,
        fodderPerCycle: fodder,
        byproductId: byproduct,
        batchQty: 2,
        byproductPrice: price,
        wholeHarvestCoins: coins,
        wholeHarvestXp: xp,
        assetKey: 'actor-' + id,
      })
      const revenue = cycles * 2 * price + coins
      expect(revenue - cost - cycles * fodder * 2.5).toBeGreaterThan(0)
      expect(revenue - cost - cycles * fodder * PASTURE_LIMITS.fodderPrice).toBeGreaterThan(0)
    },
  )
  test.for(FISH_ROWS)(
    '%s has positive fish-farming EV and exact table values',
    ([id, name, level, fryCost, grow, sellPrice, harvestXp]) => {
      expect(POND_CATALOG[id]).toEqual({
        id,
        name,
        level,
        fryCost,
        growMs: grow * 60_000,
        harvestQty: 4,
        sellPrice,
        harvestXp,
        assetKey: 'fish-' + id,
      })
      expect(4 * sellPrice - fryCost).toBeGreaterThan(0)
    },
  )
  test.for(RECIPE_ROWS)(
    '%s matches its recipe, ingredients and destination',
    ([
      id,
      tab,
      name,
      level,
      workshop,
      minutes,
      ingredients,
      output,
      value,
      craftXp,
      valueCurrency,
    ]) => {
      expect(WORKSHOP_RECIPES[id]).toEqual({
        id,
        tab,
        name,
        level,
        workshop,
        durationMs: minutes * 60_000,
        ingredients,
        output,
        value,
        craftXp,
        valueCurrency,
      })
    },
  )
  test('all seven workshop goods earn at least 1.75 times ingredient sell value', () => {
    const goods = Object.values(WORKSHOP_RECIPES).filter((recipe) => recipe.tab === 'goods')
    expect(goods).toHaveLength(7)
    for (const recipe of goods) {
      const raw = recipe.ingredients.reduce((sum, ingredient) => {
        if (ingredient.kind === 'crop')
          return sum + CROP_CATALOG[ingredient.id].sellPrice * ingredient.quantity
        if (ingredient.kind === 'fish')
          return sum + POND_CATALOG[ingredient.id].sellPrice * ingredient.quantity
        if (ingredient.kind === 'byproduct')
          return (
            sum +
            Object.values(ANIMAL_CATALOG).find((animal) => animal.byproductId === ingredient.id)!
              .byproductPrice *
              ingredient.quantity
          )
        throw new Error('Unexpected ingredient in a goods recipe')
      }, 0)
      expect(recipe.value / raw, recipe.id).toBeGreaterThanOrEqual(1.75)
    }
  })
  test('uses the XP formula, including lower bounds and cumulative progress', () => {
    expect(
      [1, 2, 3, 4, 5, 9, 13, 17, 19, 25, 27, 29].map((level) => xpForNextLevel(level)),
    ).toEqual([80, 140, 200, 260, 320, 560, 800, 1040, 1160, 1520, 1640, 1760])
    expect(xpForNextLevel(0)).toBe(80)
    expect(xpForNextLevel(-1)).toBe(80)
    expect(xpForNextLevel(1, 0)).toBe(20)
    expect(
      Array.from({ length: 9 }, (_, index) => xpForNextLevel(index + 1)).reduce(
        (sum, xp) => sum + xp,
        0,
      ),
    ).toBe(2880)
    for (let level = 1; level < 100; level++)
      expect(xpForNextLevel(level + 1)).toBeGreaterThan(xpForNextLevel(level))
  })
  test('matches soil and expansion costs without applying difficulty twice', () => {
    expect(
      SOIL_TIER_ORDER.map((id) => {
        const soil = SOIL_CATALOG[id]
        return [
          soil.unlockLevel,
          soil.upgradeCost,
          soil.voucherCost,
          soil.yieldMultiplier,
          soil.growthTimeMultiplier,
          soil.xpMultiplier,
          soil.requiredUnlockedPlots,
          soil.requiredBlackPlots,
        ]
      }),
    ).toEqual([
      [1, 0, 0, 1, 1, 1, 0, 0],
      [10, 6000, 240, 2, 0.95, 1.05, 12, 0],
      [18, 22000, 520, 3, 0.9, 1.15, 18, 0],
      [26, 65000, 960, 4, 0.8, 1.25, 0, 12],
    ])
    expect(
      LAND_EXPANSION_TABLE.map((row) => [
        row.plotIndex,
        row.unlockLevel,
        row.cost,
        row.voucherCost,
      ]),
    ).toEqual(LAND_ROWS)
  })
  test('defines all capacity upgrades, cat perks, trough limits and order constraints', () => {
    expect(ANIMAL_IDS.filter((id) => ANIMAL_CATALOG[id].enclosure === 'nest')).toHaveLength(6)
    expect(ANIMAL_IDS.filter((id) => ANIMAL_CATALOG[id].enclosure === 'pen')).toHaveLength(6)
    expect(ENCLOSURE_UPGRADES).toEqual({
      nest: [
        { level: 2, cost: 0, slots: 2 },
        { level: 6, cost: 1200, slots: 4 },
        { level: 14, cost: 6000, slots: 6 },
      ],
      pen: [
        { level: 2, cost: 0, slots: 2 },
        { level: 6, cost: 1500, slots: 4 },
        { level: 14, cost: 7500, slots: 6 },
      ],
    })
    expect(WORKSHOP_UPGRADES).toEqual([
      { level: 2, cost: 500, slots: 1 },
      { level: 5, cost: 2000, slots: 2 },
      { level: 9, cost: 5500, slots: 3 },
      { level: 14, cost: 14000, slots: 4 },
      { level: 20, cost: 32000, slots: 5 },
      { level: 26, cost: 70000, slots: 6 },
    ])
    expect(POND_UPGRADES).toEqual([
      { level: 1, cost: 0, slots: 2 },
      { level: 10, cost: 4500, slots: 4 },
      { level: 20, cost: 18000, slots: 6 },
    ])
    expect(CAT_SPEC).toMatchObject({
      level: 2,
      cost: 400,
      petXp: 10,
      petCooldownMs: 300000,
      pastureXpBonus: 0.1,
      mosquitoPenaltyMultiplier: 0.5,
    })
    expect(PASTURE_LIMITS).toMatchObject({
      fodder: 1000,
      stock: 999,
      groundPoop: 3,
      mosquitoes: 3,
      poopPrice: 30,
      fodderPrice: 10,
    })
    expect(ORDER_CONFIG).toEqual({
      active: 3,
      minIngredients: 2,
      maxIngredients: 3,
      coinMultiplier: 1.6,
      baseXp: 45,
      xpPerLevel: 18,
      dailyCap: 10,
      refreshMs: 1800000,
    })
  })
  test.for(DECORATION_ROWS)(
    '%s has exact decoration costs and XP bonuses',
    ([id, name, level, cost, buyXp, harvestXpBonus]) => {
      expect(DECORATION_CATALOG[id]).toEqual({ id, name, level, cost, buyXp, harvestXpBonus })
    },
  )
  test('bounds cumulative decoration bonuses and defines all guard dogs', () => {
    expect(decorationXpBonus([])).toBe(0)
    expect(decorationXpBonus(['windmill', 'windmill'])).toBe(0.03)
    expect(decorationXpBonus(DECORATION_IDS)).toBe(0.25)
    expect(GUARD_DOG_CATALOG).toEqual({
      shiba: {
        level: 2,
        cost: 1200,
        voucherCost: 80,
        catchChancePercent: 40,
        minimumBite: 25,
        biteMultiplier: 3,
      },
      spotted: {
        level: 6,
        cost: 4000,
        voucherCost: 220,
        catchChancePercent: 52,
        minimumBite: 40,
        biteMultiplier: 4,
      },
      husky: {
        level: 14,
        cost: 15000,
        voucherCost: 450,
        catchChancePercent: 65,
        minimumBite: 80,
        biteMultiplier: 5,
      },
    })
  })
  test('defines all seven check-in rewards and all three daily quest alternatives', () => {
    expect(CHECK_IN_REWARDS).toEqual([
      { coins: 150, fodder: 20 },
      { items: { fertilizerNormal: 2 } },
      { coins: 300, items: { dogFood: 1 } },
      { fodder: 50, items: { fertilizerFast: 1 } },
      { coins: 600, items: { fertilizerNormal: 2 } },
      { items: { fertilizerFast: 2, dogFood: 2 } },
      { coins: 1500, fodder: 100, items: { fertilizerInstant: 1 } },
    ])
    expect(DAILY_QUESTS).toEqual([
      {
        id: 'harvest',
        goals: [{ counter: 'harvested', quantity: 6 }],
        reward: { coins: 250, xp: 60 },
      },
      {
        id: 'pasture',
        goals: [
          { counter: 'pastureCollected', quantity: 3 },
          { counter: 'hazardsCleared', quantity: 2 },
        ],
        reward: { coins: 300, xp: 80 },
      },
      {
        id: 'workshop',
        goals: [
          { counter: 'crafted', quantity: 1 },
          { counter: 'ordersCompleted', quantity: 1 },
          { counter: 'helped', quantity: 3 },
        ],
        reward: { coins: 400, xp: 100, items: { fertilizerNormal: 1 } },
      },
    ])
  })
})

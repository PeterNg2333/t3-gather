import { describe, expect, test } from 'vitest'
import {
  CROP_CATALOG,
  CROP_IDS,
  LEGACY_CROP_IDS,
} from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { FARM_TUNING } from '@/plugins/games/qq-farm/model/constants.ts'
import { xpForNextLevel } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { SOIL_CATALOG } from '@/plugins/games/qq-farm/model/land.catalog.ts'
import {
  ANIMAL_CATALOG,
  ANIMAL_IDS,
  ANIMAL_REFERENCE_LEVELS,
  BYPRODUCT_IDS,
  FODDER_UNIT,
  PASTURE_LIMITS,
} from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { POND_CATALOG } from '@/plugins/games/qq-farm/model/pond.catalog.ts'
import {
  WORKSHOP_RECIPES,
  WORKSHOP_UPGRADES,
} from '@/plugins/games/qq-farm/model/workshop.catalog.ts'
import { changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import { alice, BASE_TIME, seedRoomWithPlayers } from './farm.fixture.ts'

describe('office-paced economy through level 100', () => {
  test('preserves existing IDs and extends enclosure capacity for late-game herds', () => {
    expect(FARM_TUNING.difficultyRatio).toBe(1)
    expect(CROP_IDS).toHaveLength(36)
    expect(LEGACY_CROP_IDS).toHaveLength(15)
    expect(ANIMAL_IDS.slice(0, 12)).toEqual([
      'chicken',
      'rabbit',
      'duck',
      'goose',
      'peacock',
      'swan',
      'cow',
      'sheep',
      'pig',
      'goat',
      'alpaca',
      'deer',
    ])
    expect(ANIMAL_IDS).toHaveLength(24)
    expect(BYPRODUCT_IDS).toHaveLength(22)
    expect(PASTURE_LIMITS.enclosureSlots).toBe(12)
    expect(PASTURE_LIMITS.animals).toBe(24)
    for (const ids of [CROP_IDS, ANIMAL_IDS, BYPRODUCT_IDS])
      expect(new Set(ids).size).toBe(ids.length)
  })
  test('offers half-hour, hourly and two-hour choices and caps every timer at 24 hours', () => {
    expect(CROP_CATALOG.radish.growthSeconds).toBe(1800)
    expect(CROP_CATALOG.daisy).toMatchObject({ unlockLevel: 1, growthSeconds: 3600 })
    expect(CROP_CATALOG.corn).toMatchObject({ unlockLevel: 6, growthSeconds: 7200 })
    expect(CROP_CATALOG.pumpkin).toMatchObject({ unlockLevel: 30, growthSeconds: 43_200 })
    expect(CROP_CATALOG.ginseng).toMatchObject({ unlockLevel: 55, growthSeconds: 86_400 })
    expect(CROP_CATALOG['golden-lotus'].unlockLevel).toBe(55)
    expect(
      Object.values(CROP_CATALOG).filter((crop) => crop.unlockLevel > 20).length,
    ).toBeGreaterThan(8)
    for (const crop of Object.values(CROP_CATALOG)) {
      expect(crop.unlockLevel).toBeLessThanOrEqual(100)
      expect(crop.growthSeconds).toBeGreaterThanOrEqual(1800)
      expect(crop.growthSeconds, crop.id).toBeLessThanOrEqual(86_400)
      expect(crop.reMatureSeconds).toBe(crop.seasons > 1 ? crop.growthSeconds : 0)
      expect(crop.unlockLevel).toBeGreaterThanOrEqual(SOIL_CATALOG[crop.minSoil].unlockLevel - 1)
    }
    for (const animal of Object.values(ANIMAL_CATALOG)) {
      expect(animal.growMs, animal.id).toBeLessThanOrEqual(86_400_000)
      expect(animal.cycleMs, animal.id).toBeLessThanOrEqual(86_400_000)
    }
    for (const fish of Object.values(POND_CATALOG)) {
      expect(fish.growMs, fish.id).toBeLessThanOrEqual(86_400_000)
    }
    for (const recipe of Object.values(WORKSHOP_RECIPES)) {
      expect(recipe.durationMs, recipe.id).toBeLessThanOrEqual(86_400_000)
    }
  })
  test('keeps every purchased crop profitable before upgrades and makes office visits worthwhile', () => {
    for (const crop of Object.values(CROP_CATALOG).filter((entry) => entry.source === 'shop')) {
      const gross = crop.baseYield * crop.sellPrice * crop.seasons
      expect(gross - crop.seedCost, crop.id).toBeGreaterThan(0)
      expect(gross * 0.5 - crop.seedCost, crop.id).toBeGreaterThanOrEqual(0)
    }
    const netPerHour = (id: keyof typeof CROP_CATALOG) => {
      const crop = CROP_CATALOG[id]
      return (
        (crop.baseYield * crop.sellPrice * crop.seasons - crop.seedCost) /
        ((crop.growthSeconds * crop.seasons) / 3600)
      )
    }
    expect(netPerHour('corn')).toBeGreaterThan(netPerHour('radish'))
    expect(netPerHour('rose')).toBeGreaterThan(netPerHour('corn'))
    expect(CROP_CATALOG.corn.harvestXp).toBeGreaterThan(CROP_CATALOG.radish.harvestXp)
    expect(CROP_CATALOG.fodder.harvestXp).toBeLessThan(CROP_CATALOG.radish.harvestXp)
    expect(CROP_CATALOG.ginseng.harvestXp).toBeGreaterThan(CROP_CATALOG.corn.harvestXp * 10)
    const goldXpPerVisitHour = (id: keyof typeof CROP_CATALOG) => {
      const crop = CROP_CATALOG[id]
      return (crop.harvestXp * 1.25) / (Math.ceil((crop.growthSeconds * 0.8) / 7200) * 2)
    }
    expect(goldXpPerVisitHour('blueberry')).toBeGreaterThan(goldXpPerVisitHour('tomato'))
    expect(goldXpPerVisitHour('ginseng')).toBeGreaterThan(goldXpPerVisitHour('blueberry'))
  })
  test('uses a continuous 10-level tiered curve with smooth monotonic subsystem rates', () => {
    expect([1, 10, 20, 30, 40, 50, 55].map((level) => xpForNextLevel(level))).toEqual([
      180, 1170, 3440, 7820, 15660, 28630, 38380,
    ])
    expect(xpForNextLevel(0)).toBe(180)
    expect(xpForNextLevel(-10)).toBe(180)
    expect(xpForNextLevel(Number.NaN)).toBe(180)
    expect(xpForNextLevel(Number.POSITIVE_INFINITY)).toBe(180)
    expect(xpForNextLevel(65)).toBe(62320)
    let total = 0
    for (let level = 1; level < 55; level++) {
      expect(xpForNextLevel(level + 1)).toBeGreaterThan(xpForNextLevel(level))
      if (level > 1) {
        const prevStep = xpForNextLevel(level) - xpForNextLevel(level - 1)
        const nextStep = xpForNextLevel(level + 1) - xpForNextLevel(level)
        expect(nextStep, `step at level ${level}`).toBeGreaterThanOrEqual(prevStep)
      }
      total += xpForNextLevel(level)
    }
    expect(total).toBe(565620)
    const shopCrops = Object.values(CROP_CATALOG)
      .filter((crop) => crop.source === 'shop' && crop.id !== 'fodder' && crop.id !== 'daisy')
      .sort((a, b) => a.unlockLevel - b.unlockLevel || a.growthSeconds - b.growthSeconds)
    for (let index = 1; index < shopCrops.length; index++) {
      const prevRate = shopCrops[index - 1].harvestXp / (shopCrops[index - 1].growthSeconds / 3600)
      const currRate = shopCrops[index].harvestXp / (shopCrops[index].growthSeconds / 3600)
      expect(currRate, shopCrops[index].id).toBeGreaterThanOrEqual(prevRate)
    }
    const fishList = Object.values(POND_CATALOG).sort((a, b) => a.level - b.level)
    for (let index = 1; index < fishList.length; index++) {
      const prevXpRate = fishList[index - 1].harvestXp / (fishList[index - 1].growMs / 3_600_000)
      const currXpRate = fishList[index].harvestXp / (fishList[index].growMs / 3_600_000)
      expect(currXpRate, fishList[index].id).toBeGreaterThan(prevXpRate)
    }
    const goods = Object.values(WORKSHOP_RECIPES)
      .filter((recipe) => recipe.tab === 'goods')
      .sort((a, b) => a.level - b.level)
    for (let index = 1; index < goods.length; index++) {
      const prevXpRate = goods[index - 1].craftXp / (goods[index - 1].durationMs / 3_600_000)
      const currXpRate = goods[index].craftXp / (goods[index].durationMs / 3_600_000)
      expect(currXpRate, goods[index].id).toBeGreaterThan(prevXpRate)
    }
    for (const enclosure of ['nest', 'pen'] as const) {
      const group = Object.values(ANIMAL_CATALOG)
        .filter((spec) => spec.enclosure === enclosure)
        .sort((a, b) => a.level - b.level)
      for (let index = 1; index < group.length; index++) {
        const life = (spec: (typeof group)[number]) =>
          (spec.growMs + spec.maxCycles * spec.cycleMs) / 3_600_000
        const net = (spec: (typeof group)[number]) =>
          spec.wholeHarvestCoins +
          spec.batchQty * spec.maxCycles * spec.byproductPrice -
          spec.cost -
          spec.maxCycles * spec.fodderPerCycle * PASTURE_LIMITS.fodderPrice
        expect(net(group[index]) / life(group[index]), group[index].id).toBeGreaterThan(
          net(group[index - 1]) / life(group[index - 1]),
        )
        expect(group[index].wholeHarvestXp / life(group[index]), group[index].id).toBeGreaterThan(
          group[index - 1].wholeHarvestXp / life(group[index - 1]),
        )
      }
    }
  })
  test('distinguishes historical reference levels from custom animal unlocks', () => {
    expect(ANIMAL_REFERENCE_LEVELS).toEqual({
      penguin: 9,
      turkey: 13,
      squirrel: 12,
      flamingo: 31,
      horse: 37,
      elephant: 43,
    })
    expect(ANIMAL_IDS.slice(12, 18).map((id) => ANIMAL_CATALOG[id].level)).toEqual([
      30, 35, 40, 45, 50, 55,
    ])
    expect(ANIMAL_IDS.slice(18).map((id) => ANIMAL_CATALOG[id].level)).toEqual([
      62, 76, 92, 66, 82, 100,
    ])
    for (const spec of Object.values(ANIMAL_CATALOG)) {
      const net =
        spec.wholeHarvestCoins +
        spec.batchQty * spec.maxCycles * spec.byproductPrice -
        spec.cost -
        spec.maxCycles * spec.fodderPerCycle * PASTURE_LIMITS.fodderPrice
      expect(net, spec.id).toBeGreaterThan(0)
      expect(spec.cycleMs).toBeGreaterThanOrEqual(7_200_000)
      expect((FODDER_UNIT * spec.fodderPerCycle) % spec.cycleMs, spec.id).toBe(0)
      const sameCommodity = Object.values(ANIMAL_CATALOG).filter(
        (animal) => animal.byproductId === spec.byproductId,
      )
      expect(new Set(sameCommodity.map((animal) => animal.byproductPrice)).size).toBe(1)
    }
  })
  test('fish and manufactured goods return more than their purchase or ingredient value', () => {
    for (const fish of Object.values(POND_CATALOG))
      expect(fish.sellPrice * fish.harvestQty - fish.fryCost, fish.id).toBeGreaterThan(0)
    for (const recipe of Object.values(WORKSHOP_RECIPES)) {
      expect(WORKSHOP_UPGRADES[recipe.workshop - 1].level, recipe.id).toBeLessThanOrEqual(
        recipe.level,
      )
      if (recipe.output.kind !== 'product') continue
      const raw = recipe.ingredients.reduce((sum, item) => {
        const price =
          item.kind === 'crop'
            ? CROP_CATALOG[item.id].sellPrice
            : item.kind === 'byproduct'
              ? Object.values(ANIMAL_CATALOG).find((animal) => animal.byproductId === item.id)!
                  .byproductPrice
              : item.kind === 'fish'
                ? POND_CATALOG[item.id].sellPrice
                : 0
        return sum + price * item.quantity
      }, 0)
      expect(recipe.value, recipe.id).toBeGreaterThanOrEqual(raw * 1.6)
    }
  })
  test('craft-only seeds require actual inventory, including automatic planting', () => {
    for (const crop of Object.values(CROP_CATALOG).filter((entry) => entry.source === 'workshop')) {
      const room = seedRoomWithPlayers(alice)
      room.players.alice.level = 100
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
})

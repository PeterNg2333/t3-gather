import { describe, expect, test } from 'vitest'
import {
  BASE_FERTILIZER_SECONDS,
  FARM_TUNING,
  PLAYER_DEFAULTS,
  PLOT_GRID,
  buildFertilizerDurationsMs,
} from '@/plugins/games/qq-farm/model/constants.ts'
import { BASE_CROP_SPECS, buildCropCatalog } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { xpForNextLevel } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import {
  BASE_SOIL_SPECS,
  buildLandExpansionTable,
  buildSoilCatalog,
} from '@/plugins/games/qq-farm/model/land.catalog.ts'
import { sanitizeRoomId } from '@/plugins/games/qq-farm/model/state.dto.ts'
import { alice, seedRoomWithPlayers } from './farm.fixture.ts'

describe('qq-farm farm-catalog', () => {
  test('keeps starter growth pacing separate from economy and unlock tuning', () => {
    expect(FARM_TUNING.difficultyRatio).toBe(0.5)

    const classic = buildCropCatalog(1)
    const halved = buildCropCatalog(0.5)
    const fast = buildCropCatalog(0.1)

    for (const catalog of [classic, halved, fast]) {
      for (const crop of Object.values(catalog)) {
        expect(crop.growthSeconds).toBe(classic[crop.id].growthSeconds)
        expect(crop.reMatureSeconds).toBe(crop.seasons > 1 ? crop.growthSeconds : 0)
      }
    }

    expect(classic.strawberry.unlockLevel).toBe(18)
    expect(halved.strawberry.unlockLevel).toBe(9)
    expect(fast.strawberry.unlockLevel).toBe(2)

    expect(halved.radish.seedCost).toBe(Math.round(BASE_CROP_SPECS.radish.seedCost / 2))
    expect(fast.radish.sellPrice).toBe(BASE_CROP_SPECS.radish.sellPrice)

    const classicSoils = buildSoilCatalog(1)
    const halvedSoils = buildSoilCatalog(0.5)
    const fastSoils = buildSoilCatalog(0.1)
    expect(classicSoils.red.unlockLevel).toBe(BASE_SOIL_SPECS.red.unlockLevel)
    expect(halvedSoils.red.unlockLevel).toBe(10)
    expect(halvedSoils.red.upgradeCost).toBe(6000)
    expect(halvedSoils.black.yieldMultiplier).toBe(3)
    expect(fastSoils.gold.unlockLevel).toBe(6)

    const halvedExpansions = buildLandExpansionTable(0.5)
    const fastExpansions = buildLandExpansionTable(0.1)
    expect(halvedExpansions[0].cost).toBe(1000)
    expect(halvedExpansions[0].unlockLevel).toBe(2)
    expect(fastExpansions[0].cost).toBe(200)

    expect(xpForNextLevel(1, 1)).toBe(160)
    expect(xpForNextLevel(1, 0.5)).toBe(80)
    expect(xpForNextLevel(5, 0.5)).toBe(320)
    expect(xpForNextLevel(1, 0.1)).toBe(20)

    const classicFert = buildFertilizerDurationsMs(1)
    const halvedFert = buildFertilizerDurationsMs(0.5)
    const fastFert = buildFertilizerDurationsMs(0.1)
    expect(classicFert.normalReductionMs).toBe(BASE_FERTILIZER_SECONDS.normal * 1000)
    expect(halvedFert.normalReductionMs).toBe(5 * 60_000)
    expect(halvedFert.fastReductionMs).toBe(15 * 60_000)
    expect(fastFert.fastReductionMs).toBe(3 * 60_000)
  })

  test('sanitizes room ids and initializes classic starter wallet and plots', () => {
    expect(sanitizeRoomId('team-farm')).toBe('team-farm')
    expect(sanitizeRoomId('  invalid room!!  ')).toBe('invalid-room--')
    expect(sanitizeRoomId('')).toBe('team-farm')

    const state = seedRoomWithPlayers(alice)
    const farm = state.players[alice.uid]
    expect(farm.coins).toBe(PLAYER_DEFAULTS.startingCoins)
    expect(farm.vouchers).toBe(PLAYER_DEFAULTS.startingVouchers)
    expect(farm.plots).toHaveLength(PLOT_GRID.totalPlots)
    expect(farm.plots.filter((plot) => plot.unlocked)).toHaveLength(PLOT_GRID.initialUnlockedPlots)
    expect(farm.seeds.radish).toBe(PLAYER_DEFAULTS.startingRadishSeeds)
  })
})

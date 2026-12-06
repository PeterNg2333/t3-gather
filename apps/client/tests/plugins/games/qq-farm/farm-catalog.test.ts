import { describe, expect, test } from 'vitest'
import {
  CLASSIC_FERTILIZER_SECONDS,
  FARM_TUNING,
  PLAYER_DEFAULTS,
  PLOT_GRID,
  buildFertilizerDurationsMs,
} from '@/plugins/games/qq-farm/model/constants.ts'
import {
  CLASSIC_CROP_SPECS,
  buildCropCatalog,
} from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { xpForNextLevel } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import {
  CLASSIC_SOIL_SPECS,
  buildLandExpansionTable,
  buildSoilCatalog,
} from '@/plugins/games/qq-farm/model/land.catalog.ts'
import { sanitizeRoomId } from '@/plugins/games/qq-farm/model/state.dto.ts'
import { alice, seedRoomWithPlayers } from './farm.fixture.ts'

describe('qq-farm farm-catalog', () => {
  test('scales classic 1.0x QQ Farm tables cleanly across difficultyRatio values', () => {
    expect(FARM_TUNING.difficultyRatio).toBe(0.5)

    const classic = buildCropCatalog(1)
    const halved = buildCropCatalog(0.5)
    const fast = buildCropCatalog(0.1)

    expect(classic.radish.growthSeconds).toBe(10 * 3600)
    expect(halved.radish.growthSeconds).toBe(5 * 3600)
    expect(fast.radish.growthSeconds).toBe(3600)

    expect(classic.strawberry.unlockLevel).toBe(10)
    expect(halved.strawberry.unlockLevel).toBe(5)
    expect(fast.strawberry.unlockLevel).toBe(1)
    expect(halved.strawberry.growthSeconds).toBe(12 * 3600)
    expect(halved.strawberry.reMatureSeconds).toBe(5.5 * 3600)

    expect(halved.radish.seedCost).toBe(CLASSIC_CROP_SPECS.radish.seedCost)
    expect(fast.radish.sellPrice).toBe(CLASSIC_CROP_SPECS.radish.sellPrice)

    const classicSoils = buildSoilCatalog(1)
    const halvedSoils = buildSoilCatalog(0.5)
    const fastSoils = buildSoilCatalog(0.1)
    expect(classicSoils.red.unlockLevel).toBe(CLASSIC_SOIL_SPECS.red.unlockLevel)
    expect(halvedSoils.red.unlockLevel).toBe(10)
    expect(halvedSoils.red.upgradeCost).toBe(5000)
    expect(halvedSoils.black.yieldMultiplier).toBe(2)
    expect(fastSoils.gold.unlockLevel).toBe(5)

    const halvedExpansions = buildLandExpansionTable(0.5)
    const fastExpansions = buildLandExpansionTable(0.1)
    expect(halvedExpansions[0].cost).toBe(1500)
    expect(halvedExpansions[0].unlockLevel).toBe(2)
    expect(fastExpansions[0].cost).toBe(300)

    expect(xpForNextLevel(1, 1)).toBe(200)
    expect(xpForNextLevel(1, 0.5)).toBe(100)
    expect(xpForNextLevel(5, 0.5)).toBe(500)
    expect(xpForNextLevel(1, 0.1)).toBe(20)

    const classicFert = buildFertilizerDurationsMs(1)
    const halvedFert = buildFertilizerDurationsMs(0.5)
    const fastFert = buildFertilizerDurationsMs(0.1)
    expect(classicFert.normalReductionMs).toBe(CLASSIC_FERTILIZER_SECONDS.normal * 1000)
    expect(halvedFert.normalReductionMs).toBe(3600 * 1000)
    expect(halvedFert.fastReductionMs).toBe(2.5 * 3600 * 1000)
    expect(fastFert.fastReductionMs).toBe(1800 * 1000)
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

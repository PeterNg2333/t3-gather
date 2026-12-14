import { describe, expect, test } from 'vitest'
import { changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import { CROP_CATALOG } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { evaluatePlot } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { normalizeRoomState } from '@/plugins/games/qq-farm/model/save-migration.helper.ts'
import { FARM_ASSET_URLS, cropAssetKey } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { alice, BASE_TIME, seedRoomWithPlayers } from './farm.fixture.ts'

describe('new crops and save compatibility', () => {
  test('old saves receive empty new inventories while retaining crops and balances', () => {
    const old = seedRoomWithPlayers(alice)
    const before = structuredClone(old)
    for (const id of [
      'tomato',
      'eggplant',
      'cosmos',
      'marigold',
      'daisy',
      'tulip',
      'lavender',
    ] as const) {
      Reflect.deleteProperty(old.players.alice.seeds, id)
      Reflect.deleteProperty(old.players.alice.barn, id)
      before.players.alice.seeds[id] = 0
    }
    expect(normalizeRoomState(old, alice.uid, BASE_TIME)).toEqual(before)
    expect(old.players.alice.seeds.tomato).toBeUndefined()
  })
  test.each(['tomato', 'eggplant', 'cosmos', 'marigold', 'daisy', 'tulip', 'lavender'] as const)(
    '%s grows, harvests into the barn, and has real art for every stage',
    (id) => {
      let state = seedRoomWithPlayers(alice)
      state.players.alice.level = 20
      state.players.alice.coins = 10000
      state = changeFarm(
        state,
        { type: 'plant', cropId: id, plotIndex: 0 },
        { player: alice, now: BASE_TIME },
      )
      const duration = CROP_CATALOG[id].growthSeconds * 1000
      const plot = state.players.alice.plots[0]
      for (const [progress, stage] of [
        [0.01, 'seed'],
        [0.25, 'sprout'],
        [0.7, 'growing'],
        [1.01, 'mature'],
      ] as const) {
        expect(evaluatePlot(plot, BASE_TIME + duration * progress).stage).toBe(stage)
        expect(FARM_ASSET_URLS[cropAssetKey(id, stage)!]).toMatch(/\.(webp|png)/)
      }
      state = changeFarm(
        state,
        { type: 'harvest', plotIndex: 0 },
        { player: alice, now: BASE_TIME + duration + 1000 },
      )
      expect(state.players.alice.barn[id]).toBeGreaterThan(0)
      expect(FARM_ASSET_URLS[`${id}-harvest`]).toContain(`${id}-harvest.webp`)
      expect(state.players.alice.plots[0].withered).toBe(CROP_CATALOG[id].seasons === 1)
      expect(Number.isFinite(state.players.alice.xp)).toBe(true)
    },
  )
})

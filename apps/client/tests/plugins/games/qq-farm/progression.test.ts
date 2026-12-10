import { describe, expect, test } from 'vitest'
import { changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import { CROP_CATALOG } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import type { FarmAction } from '@/plugins/games/qq-farm/model/types.ts'
import { alice, BASE_TIME, seedRoomWithPlayers } from './farm.fixture.ts'

describe('office-paced starter progression', () => {
  test('starts at thirty minutes and remains solvent with two-hour visits', () => {
    let state = seedRoomWithPlayers(alice)
    let now = BASE_TIME
    const act = (action: FarmAction) => {
      state = changeFarm(state, action, { player: alice, now })
    }
    for (let round = 0; round < 10; round++) {
      const crop = Object.values(CROP_CATALOG)
        .filter(
          (entry) =>
            entry.source === 'shop' &&
            entry.minSoil === 'ordinary' &&
            entry.seasons === 1 &&
            entry.unlockLevel <= state.players.alice.level &&
            entry.growthSeconds <= 7200,
        )
        .sort((a, b) => b.harvestXp - a.harvestXp)[0]
      for (let plotIndex = 0; plotIndex < 6; plotIndex++) {
        if (round > 0) act({ type: 'plow', plotIndex })
        act({ type: 'plant', cropId: crop.id, plotIndex })
      }
      expect(() => act({ type: 'harvest', plotIndex: 0 })).toThrow(/still growing/)
      now += 7_200_000
      for (let plotIndex = 0; plotIndex < 6; plotIndex++) act({ type: 'harvest', plotIndex })
      act({ type: 'sell-all' })
      expect(state.players.alice.coins).toBeGreaterThan(0)
      expect(state.players.alice.vouchers).toBe(50)
    }
    expect(state.players.alice.level).toBeGreaterThanOrEqual(3)
    expect(state.players.alice.level).toBeLessThan(10)
  })
  test('preserves gift seeds while requiring their new unlock levels', () => {
    const farm = seedRoomWithPlayers(alice).players.alice
    for (const id of ['daisy', 'tulip', 'cosmos'] as const) {
      expect(CROP_CATALOG[id].unlockLevel).toBe({ daisy: 1, tulip: 5, cosmos: 4 }[id])
      expect(CROP_CATALOG[id].minSoil).toBe('ordinary')
      expect(farm.seeds[id]).toBe(2)
    }
  })
})

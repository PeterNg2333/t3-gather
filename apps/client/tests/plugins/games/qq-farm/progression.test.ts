import { describe, expect, test } from 'vitest'
import { changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import { CROP_CATALOG } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import type { CropId, FarmAction } from '@/plugins/games/qq-farm/model/types.ts'
import { alice, BASE_TIME, seedRoomWithPlayers } from './farm.fixture.ts'

describe('30-minute farm progression', () => {
  test('a starter can gain a level each round through level five without boosts or paid currency', () => {
    let state = seedRoomWithPlayers(alice)
    let now = BASE_TIME
    const act = (action: FarmAction) => {
      state = changeFarm(state, action, { player: alice, now })
    }
    const rounds: CropId[][] = [
      ['radish', 'radish', 'radish', 'radish', 'daisy', 'daisy'],
      Array<CropId>(6).fill('carrot'),
      Array<CropId>(6).fill('corn'),
      Array<CropId>(6).fill('tomato'),
    ]
    for (const [round, crops] of rounds.entries()) {
      crops.forEach((cropId, plotIndex) => {
        if (round > 0) act({ type: 'plow', plotIndex })
        act({ type: 'plant', cropId, plotIndex })
      })
      expect(() => act({ type: 'harvest', plotIndex: 0 })).toThrow(/still growing/)
      now += 30 * 60_000
      for (let plotIndex = 0; plotIndex < 6; plotIndex++) act({ type: 'harvest', plotIndex })
      act({ type: 'sell-all' })
      expect(state.players.alice.level).toBeGreaterThanOrEqual(round + 2)
      expect(state.players.alice.coins).toBeGreaterThan(0)
      expect(state.players.alice.vouchers).toBe(50)
    }
  })

  test('starter flower seeds are preserved and follow the new level gates', () => {
    const farm = seedRoomWithPlayers(alice).players.alice
    for (const id of ['daisy', 'tulip', 'cosmos'] as const) {
      expect(CROP_CATALOG[id].unlockLevel).toBe({ daisy: 1, tulip: 3, cosmos: 2 }[id])
      expect(CROP_CATALOG[id].minSoil).toBe('ordinary')
      expect(CROP_CATALOG[id].seedCost).toBeLessThanOrEqual(farm.coins)
      expect(farm.seeds[id]).toBe(2)
    }
  })
})

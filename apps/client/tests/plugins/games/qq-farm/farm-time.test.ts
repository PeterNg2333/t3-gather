import { describe, expect, test } from 'vitest'
import { PLAYER_DEFAULTS } from '@/plugins/games/qq-farm/model/constants.ts'
import { normalizeRoomState } from '@/plugins/games/qq-farm/model/save-migration.helper.ts'
import { hydrateFarmPart, splitFarmPart } from '@/plugins/games/qq-farm/model/sync.helper.ts'
import { FARM_TOKEN_IDS } from '@/plugins/games/qq-farm/model/tokens.catalog.ts'
import { alice, BASE_TIME, seedRoomWithPlayers } from './farm.fixture.ts'

describe('qq-farm legacy voucher fields', () => {
  test('starts new players with zero vouchers and hydrates legacy t3Time untouched', () => {
    expect(PLAYER_DEFAULTS.startingVouchers).toBe(0)
    const state = seedRoomWithPlayers(alice)
    expect(state.players.alice.vouchers).toBe(0)

    state.players.alice.vouchers = 275
    state.players.alice.t3Time = {
      lastHeartbeatAt: BASE_TIME,
      accruedMs: 12_000,
      dailyEarned: 100,
      dailyDayKey: '2023-11-14',
    }
    const split = splitFarmPart(state.players.alice)
    const hydrated = hydrateFarmPart(split.state, {
      [FARM_TOKEN_IDS.coins]: state.players.alice.coins,
      [FARM_TOKEN_IDS.vouchers]: 275,
    })
    expect(hydrated.vouchers).toBe(275)
    expect(hydrated.t3Time).toEqual(state.players.alice.t3Time)

    const normalized = normalizeRoomState(state, alice.uid, BASE_TIME + 3_600_000)
    expect(normalized.players.alice.vouchers).toBe(275)
    expect(normalized.players.alice.t3Time).toEqual(state.players.alice.t3Time)
  })
})

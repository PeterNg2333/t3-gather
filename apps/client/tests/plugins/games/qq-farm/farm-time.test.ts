import { describe, expect, test } from 'vitest'
import { applyFarmTransition, changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import { T3_TIME_CONFIG } from '@/plugins/games/qq-farm/model/constants.ts'
import { projectT3VoucherProgress } from '@/plugins/games/qq-farm/model/t3-time.helper.ts'
import { alice, BASE_TIME, seedRoomWithPlayers } from './farm.fixture.ts'

describe('qq-farm farm-time', () => {
  test('tracks T3 online time with 5-minute clamp, 100/hr rate, and 1200 daily cap', () => {
    let state = seedRoomWithPlayers(alice)
    const startVouchers = state.players[alice.uid].vouchers

    const projection = projectT3VoucherProgress(state.players[alice.uid].t3Time, BASE_TIME + 72_000)
    expect(projection.pendingVouchers).toBe(0)

    state = changeFarm(
      state,
      {
        type: 't3-heartbeat',
        intervals: [{ activeSince: BASE_TIME, observedAt: BASE_TIME + 10 * 60 * 1000 }],
      },
      { player: alice, now: BASE_TIME + 10 * 60 * 1000 },
    )
    const maxPerTickVouchers = Math.floor(
      T3_TIME_CONFIG.maxHeartbeatDeltaMs / T3_TIME_CONFIG.msPerVoucher,
    )
    expect(state.players[alice.uid].vouchers).toBe(startVouchers + maxPerTickVouchers)

    state.players[alice.uid].t3Time.dailyEarned = T3_TIME_CONFIG.maxDailyVouchers - 1
    state.players[alice.uid].t3Time.accruedMs = 0
    const beforeCap = state.players[alice.uid].vouchers
    const res = applyFarmTransition(
      state,
      {
        type: 't3-heartbeat',
        intervals: [
          { activeSince: BASE_TIME + 10 * 60 * 1000, observedAt: BASE_TIME + 15 * 60 * 1000 },
        ],
      },
      { player: alice, now: BASE_TIME + 15 * 60 * 1000 },
    )
    expect(res.state.players[alice.uid].vouchers).toBe(beforeCap + 1)
    expect(res.state.players[alice.uid].t3Time.dailyEarned).toBe(T3_TIME_CONFIG.maxDailyVouchers)

    const cappedRes = applyFarmTransition(
      res.state,
      { type: 'claim-t3-vouchers' },
      { player: alice, now: BASE_TIME + 20 * 60 * 1000 },
    )
    expect(cappedRes.state.players[alice.uid].vouchers).toBe(beforeCap + 1)
    expect(cappedRes.feedback.message).toMatch(/cap/i)
  })
})

import { expect, test } from 'vitest'
import type { User } from '@/kernel/sdk.ts'
import { changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import { projectT3VoucherProgress } from '@/plugins/games/qq-farm/model/t3-time.helper.ts'

const player: User = { uid: 'alice', displayName: 'Alice', avatar: { presetId: 'default' } }
const start = 1_700_000_000_000

test('a claim after an unlinked idle hour cannot award T3 work vouchers', () => {
  const joined = changeFarm(null, { type: 'join' }, { player, now: start })
  const claimed = changeFarm(
    joined,
    { type: 'claim-t3-vouchers' },
    { player, now: start + 3_600_000 },
  )
  expect(claimed.players.alice.vouchers).toBe(joined.players.alice.vouchers)
  expect(
    projectT3VoucherProgress(joined.players.alice.t3Time, start + 3_600_000).pendingVouchers,
  ).toBe(0)
})

test('overlapping observed activity intervals are credited once across tabs and retries', () => {
  const joined = changeFarm(null, { type: 'join' }, { player, now: start })
  const action = {
    type: 't3-heartbeat',
    intervals: [{ activeSince: start, observedAt: start + 72_000 }],
  } as const
  const first = changeFarm(joined, action, { player, now: start + 72_000 })
  const repeated = changeFarm(first, action, { player, now: start + 73_000 })
  expect(first.players.alice.vouchers).toBe(joined.players.alice.vouchers + 2)
  expect(repeated.players.alice.vouchers).toBe(first.players.alice.vouchers)
})

test('out-of-order batches count the union of intervals without idle gaps or duplicate time', () => {
  const joined = changeFarm(null, { type: 'join' }, { player, now: start })
  const action = {
    type: 't3-heartbeat',
    intervals: [
      { activeSince: start + 90_000, observedAt: start + 120_000 },
      { activeSince: start, observedAt: start + 36_000 },
      { activeSince: start + 18_000, observedAt: start + 36_000 },
    ],
  } as const
  const state = changeFarm(joined, action, { player, now: start + 120_000 })
  expect(state.players.alice.vouchers).toBe(51)
  expect(state.players.alice.t3Time.accruedMs).toBe(30_000)
  expect(changeFarm(state, action, { player, now: start + 121_000 }).players.alice.vouchers).toBe(
    51,
  )
})

import { expect, test } from 'vitest'
import type { User } from '@/kernel/sdk.ts'
import { changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import { CROP_CATALOG } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { hasSeat, withSeat } from '@/plugins/games/qq-farm/model/seat.helper.ts'
import type { FarmRoomState } from '@/plugins/games/qq-farm/model/types.ts'

const players: User[] = Array.from({ length: 8 }, (_, index) => ({
  uid: `player-${index}`,
  displayName: `Player ${index}`,
  avatar: { presetId: 'default' },
}))
const start = 1_700_000_000_000

test('eight independent players have stable unique seats and cannot steal a season twice', () => {
  let state: FarmRoomState | null = null
  for (const player of players) state = changeFarm(state, { type: 'join' }, { player, now: start })
  const joined = state!
  expect(Object.values(joined.players).map((farm) => farm.seat)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
  state = changeFarm(
    joined,
    { type: 'plant', plotIndex: 0, cropId: 'radish' },
    { player: players[0], now: start },
  )
  const now = start + CROP_CATALOG.radish.growthSeconds * 1000 + 1
  const action = { type: 'steal', ownerId: players[0].uid, plotIndex: 0 } as const
  state = changeFarm(state, action, { player: players[7], now })
  const plot = state.players[players[0].uid].plots[0]
  expect(hasSeat(plot.stolenBySeats, 7)).toBe(true)
  expect(hasSeat(plot.stolenBySeats, 1)).toBe(false)
  expect(() => changeFarm(state, action, { player: players[7], now: now + 1 })).toThrow(/already/i)
  expect(joined.players[players[0].uid].plots[0].cropId).toBeNull()
})

test('seat membership remains exact above the 32-bit boundary', () => {
  const seats = withSeat(withSeat(0, 1), 49)
  expect(hasSeat(seats, 1)).toBe(true)
  expect(hasSeat(seats, 49)).toBe(true)
  expect(hasSeat(seats, 17)).toBe(false)
  expect(withSeat(seats, 49)).toBe(seats)
})

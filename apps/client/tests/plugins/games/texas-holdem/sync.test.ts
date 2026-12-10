import { describe, expect, test } from 'vitest'
import {
  FARM_COINS,
  holdemRoomSpec,
  tableReserves,
} from '@/plugins/games/texas-holdem/model/sync.dto.ts'
import { startHand } from '@/plugins/games/texas-holdem/model/table.reducer.ts'
import { actor, seatedTable } from './holdem.fixture.ts'

describe('Holdem legacy room migration', () => {
  test('preserves the legacy table while moving its chip reserve to the generic room', () => {
    const table = seatedTable({ alice: 400, bob: 600 })
    expect(holdemRoomSpec.legacy?.readBoard?.(table)).toEqual({ table })
    expect(holdemRoomSpec.emptyBoard()).toEqual({ table: null })
    expect(holdemRoomSpec.board.safeParse({ table }).success).toBe(true)
    expect(holdemRoomSpec.board.safeParse({ table: { version: 2 } }).success).toBe(false)
    expect(tableReserves(null)).toEqual({ [FARM_COINS]: 0 })
    expect(tableReserves(table)).toEqual({ [FARM_COINS]: 1_000 })
  })

  test('includes committed blinds in an unfinished legacy hand', () => {
    const table = startHand(seatedTable({ alice: 400, bob: 600 }), actor('alice'), true)
    expect(table.hand?.players.reduce((sum, player) => sum + player.committed, 0)).toBe(15)
    expect(table.seats.reduce((sum, seat) => sum + (seat?.stack ?? 0), 0)).toBe(985)
    expect(tableReserves(table)).toEqual({ [FARM_COINS]: 1_000 })
  })

  test('does not count completed-hand commitments again after the chips were returned to stacks', () => {
    const seated = seatedTable({ alice: 400, bob: 600 })
    const playing = startHand(seated, actor('alice'), true)
    if (!playing.hand) throw new Error('A hand must have started.')
    const done = {
      ...playing,
      seats: seated.seats,
      hand: { ...playing.hand, phase: 'done' as const, endedAt: 2_000 },
    }
    expect(done.hand.players.reduce((sum, player) => sum + player.committed, 0)).toBe(15)
    expect(tableReserves(done)).toEqual({ [FARM_COINS]: 1_000 })
  })

  test('rejects damaged, newer and overflowing legacy reserves', () => {
    expect(() => tableReserves({ version: 2 })).toThrow('newer version')
    expect(() => tableReserves({ version: 1, seats: [] })).toThrow('could not be read')
    const huge = seatedTable({ alice: Number.MAX_SAFE_INTEGER, bob: Number.MAX_SAFE_INTEGER })
    expect(() => tableReserves(huge)).toThrow('invalid chip reserves')
  })
})

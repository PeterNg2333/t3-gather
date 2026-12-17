import { describe, expect, test } from 'vitest'
import {
  FARM_COINS,
  bigTwoRoomSpec,
  tableReserves,
} from '@/plugins/games/big-two/model/sync.dto.ts'
import { endRoom } from '@/plugins/games/big-two/model/table.reducer.ts'
import { actor, seatedTable } from './big-two.fixture.ts'

describe('Big Two legacy room migration', () => {
  test('preserves the legacy table while moving its coin reserve to the generic room', () => {
    const table = seatedTable({ alice: 400, bob: 600 })
    expect(bigTwoRoomSpec.legacy?.readBoard?.(table)).toEqual({ table })
    expect(bigTwoRoomSpec.emptyBoard()).toEqual({ table: null })
    expect(bigTwoRoomSpec.board.safeParse({ table }).success).toBe(true)
    expect(bigTwoRoomSpec.board.safeParse({ table: { version: 2 } }).success).toBe(false)
    expect(bigTwoRoomSpec.board.safeParse({ table: undefined }).success).toBe(false)
    expect(bigTwoRoomSpec.board.safeParse({ table: null }).success).toBe(true)
    expect(tableReserves(null)).toEqual({ [FARM_COINS]: 0 })
    expect(tableReserves(table)).toEqual({ [FARM_COINS]: 1_000 })
  })

  test('includes unclaimed coins from an ended legacy room', () => {
    const table = endRoom(seatedTable({ alice: 400, bob: 600 }), actor('alice'))
    expect(table.seats.every((seat) => seat === null)).toBe(true)
    expect(table.unclaimed.reduce((sum, entry) => sum + entry.amount, 0)).toBe(1_000)
    expect(tableReserves(table)).toEqual({ [FARM_COINS]: 1_000 })
  })

  test('rejects damaged, newer and overflowing legacy reserves', () => {
    expect(() => tableReserves({ version: 2 })).toThrow('newer version')
    expect(() => tableReserves({ version: 1, seats: [] })).toThrow('could not be read')
    const huge = seatedTable({ alice: Number.MAX_SAFE_INTEGER, bob: Number.MAX_SAFE_INTEGER })
    expect(() => tableReserves(huge)).toThrow('invalid coin reserves')
  })
})

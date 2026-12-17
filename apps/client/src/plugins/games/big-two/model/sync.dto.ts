import * as z from 'zod/mini'
import { toTokenId, type RoomSpec, type SyncedGameRuntime } from '@/kernel/sdk.ts'
import { FARM_ROOM, ROOM_DOC } from './constants.ts'
import { readTable, type TableState } from './table.dto.ts'

interface BigTwoBoard {
  table: TableState | null
}

type BigTwoPart = Record<string, never>

const FARM_COINS = toTokenId('qq-farm.coins')

const BigTwoBoardSchema = z.custom<BigTwoBoard>((value) => {
  if (typeof value !== 'object' || value === null || !('table' in value)) return false
  try {
    readTable(value.table)
    return true
  } catch {
    return false
  }
})

const tableReserves = (value: unknown): Readonly<Record<string, number>> => {
  const table = readTable(value)
  if (!table) return { [FARM_COINS]: 0 }
  const stacks = table.seats.reduce((sum, seat) => sum + (seat?.stack ?? 0), 0)
  const unclaimed = table.unclaimed.reduce((sum, entry) => sum + entry.amount, 0)
  const total = stacks + unclaimed
  if (!Number.isSafeInteger(total) || total < 0)
    throw new Error('This table has invalid coin reserves.')
  return { [FARM_COINS]: total }
}

const bigTwoRoomSpec: RoomSpec<BigTwoBoard, BigTwoPart> = {
  schemaVersion: ROOM_DOC.schemaVersion,
  board: BigTwoBoardSchema,
  part: z.strictObject({}),
  emptyBoard: () => ({ table: null }),
  maxParts: 1,
  partWriters: 'owner-only',
  legacy: {
    readPart: () => null,
    readBoard: (value) => ({ table: readTable(value) }),
    readReserves: tableReserves,
  },
}

const bigTwoSync = {
  archetype: 'turn-based',
  room: bigTwoRoomSpec,
  tokens: { uses: [{ id: FARM_COINS, roomId: FARM_ROOM.roomId }] },
} as const

type BigTwoRuntime = SyncedGameRuntime<Record<string, never>, typeof bigTwoSync>

export { FARM_COINS, bigTwoRoomSpec, bigTwoSync, tableReserves }
export type { BigTwoBoard, BigTwoPart, BigTwoRuntime }

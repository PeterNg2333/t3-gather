import * as z from 'zod/mini'
import {
  toTokenId,
  type RoomSpec,
  type SyncManifest,
  type SyncedGameRuntime,
} from '@/kernel/sdk.ts'
import { FARM_ROOM, ROOM_DOC } from './constants.ts'
import { readTable, type TableState } from './table.dto.ts'
import { tableReserves as computeTableReserves } from './table.reducer.ts'

interface BigTwoBoard {
  table: TableState | null
}

type BigTwoPart = Record<string, never>

const FARM_COINS = toTokenId('qq-farm.coins')

const BigTwoBoardSchema = z.custom<BigTwoBoard>((value) => {
  if (typeof value !== 'object' || value === null || !('table' in value)) return false
  const table = (value as { table: unknown }).table
  if (table === null) return true
  if (typeof table !== 'object') return false
  try {
    return readTable(table) !== null
  } catch {
    return false
  }
})

const tableReserves = (value: unknown): Readonly<Record<string, number>> => {
  const table = readTable(value)
  if (!table) return { [FARM_COINS]: 0 }
  const total = computeTableReserves(table)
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
} as const satisfies SyncManifest<BigTwoBoard, BigTwoPart>

type BigTwoRuntime = SyncedGameRuntime<Record<string, never>, typeof bigTwoSync>

export { FARM_COINS, bigTwoRoomSpec, bigTwoSync, tableReserves }
export type { BigTwoBoard, BigTwoPart, BigTwoRuntime }

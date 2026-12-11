import * as z from 'zod/mini'
import { toTokenId, type RoomSpec, type SyncedGameRuntime } from '@/kernel/sdk.ts'
import { FARM_ROOM } from './constants.ts'
import { readTable, type TableState } from './table.dto.ts'

interface HoldemBoard {
  table: TableState | null
}

type HoldemPart = Record<string, never>

const FARM_COINS = toTokenId('qq-farm.coins')

const HoldemBoardSchema = z.custom<HoldemBoard>((value) => {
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
  const committed =
    table.hand && table.hand.phase !== 'done'
      ? table.hand.players.reduce((sum, player) => sum + player.committed, 0)
      : 0
  const total = stacks + committed
  if (!Number.isSafeInteger(total) || total < 0)
    throw new Error('This table has invalid chip reserves.')
  return { [FARM_COINS]: total }
}

const holdemRoomSpec: RoomSpec<HoldemBoard, HoldemPart> = {
  schemaVersion: 1,
  board: HoldemBoardSchema,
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

const holdemSync = {
  archetype: 'turn-based',
  room: holdemRoomSpec,
  tokens: { uses: [{ id: FARM_COINS, roomId: FARM_ROOM.roomId }] },
} as const

type HoldemRuntime = SyncedGameRuntime<Record<string, never>, typeof holdemSync>

export { FARM_COINS, holdemRoomSpec, holdemSync, tableReserves }
export type { HoldemBoard, HoldemPart, HoldemRuntime }

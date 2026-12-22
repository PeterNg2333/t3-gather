import * as z from 'zod/mini'
import type { RoomSpec, SyncedGameRuntime } from '@/kernel/sdk.ts'
import { ROOM_DOC } from './constants.ts'
import { readRoomState, type BilliardsRoomState } from './room.dto.ts'

interface BilliardsBoard {
  readonly table: BilliardsRoomState | null
}

type BilliardsPart = Record<string, never>

const BilliardsBoardSchema = z.custom<BilliardsBoard>((value) => {
  if (typeof value !== 'object' || value === null || !('table' in value)) return false
  try {
    readRoomState(value.table)
    return true
  } catch {
    return false
  }
})

const billiardsRoomSpec: RoomSpec<BilliardsBoard, BilliardsPart> = {
  schemaVersion: ROOM_DOC.schemaVersion,
  board: BilliardsBoardSchema,
  part: z.strictObject({}),
  emptyBoard: () => ({ table: null }),
  maxParts: 1,
  partWriters: 'owner-only',
}

const billiardsSync = {
  archetype: 'turn-based',
  room: billiardsRoomSpec,
} as const

type BilliardsRuntime = SyncedGameRuntime<Record<never, never>, typeof billiardsSync>

export { billiardsRoomSpec, billiardsSync }
export type { BilliardsBoard, BilliardsPart, BilliardsRuntime }

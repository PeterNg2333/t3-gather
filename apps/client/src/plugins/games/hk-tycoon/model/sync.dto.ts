import * as z from 'zod/mini'
import type { RoomSpec, SyncedGameRuntime } from '@/kernel/sdk.ts'
import type { HkTycoonChannel } from '../channel.types.ts'
import { ROOM_DOC } from './constants.ts'
import { readGameState, type GameState } from './game.dto.ts'

interface HkTycoonBoard {
  readonly game: GameState | null
}

type HkTycoonPart = Record<string, never>

const HkTycoonBoardSchema = z.custom<HkTycoonBoard>((value) => {
  if (typeof value !== 'object' || value === null || !('game' in value)) return false
  try {
    readGameState(value.game)
    return true
  } catch {
    return false
  }
})

const hkTycoonRoomSpec: RoomSpec<HkTycoonBoard, HkTycoonPart> = {
  schemaVersion: ROOM_DOC.schemaVersion,
  board: HkTycoonBoardSchema,
  part: z.strictObject({}),
  emptyBoard: () => ({ game: null }),
  maxParts: 1,
  partWriters: 'owner-only',
}

const hkTycoonSync = {
  archetype: 'turn-based',
  room: hkTycoonRoomSpec,
} as const

type HkTycoonRuntime = SyncedGameRuntime<HkTycoonChannel, typeof hkTycoonSync>

export { hkTycoonRoomSpec, hkTycoonSync }
export type { HkTycoonBoard, HkTycoonPart, HkTycoonRuntime }

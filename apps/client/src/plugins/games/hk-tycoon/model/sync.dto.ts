import * as z from 'zod/mini'
import type { RoomSpec, SyncedGameRuntime } from '@/kernel/sdk.ts'
import type { HkTycoonChannel } from '../channel.types.ts'
import { ROOM_DOC } from './constants.ts'
import { GameStateSchema, type GameState } from './game.dto.ts'

interface HkTycoonBoard {
  readonly game: GameState | null
}

type HkTycoonPart = Record<string, never>

const HkTycoonBoardSchema: z.ZodMiniType<HkTycoonBoard> = z.object({
  game: z.nullable(GameStateSchema),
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

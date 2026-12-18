import * as z from 'zod/mini'
import { toTokenId, type NoChannel, type RoomSpec, type SyncedGameRuntime } from '@/kernel/sdk.ts'
import { FORTUNES } from './fortune.catalog.ts'
import type { FortunePart } from './fortune.reducer.ts'

type FortuneBoard = Record<string, never>

const FARM_COINS = toTokenId('qq-farm.coins')
const FARM_ROOM_ID = 'team-farm'
const FORTUNE_MAX_PARTS = 50
const FORTUNE_MAX_DAILY_DRAWS = 10_000

const FortunePartSchema: z.ZodMiniType<FortunePart> = z.strictObject({
  utcDay: z.string(),
  drawsToday: z.int().check(z.gte(0), z.lte(FORTUNE_MAX_DAILY_DRAWS)),
  stickIndex: z.int().check(z.gte(0), z.lt(FORTUNES.length)),
})

const fortuneRoomSpec: RoomSpec<FortuneBoard, FortunePart> = {
  schemaVersion: 1,
  board: z.strictObject({}),
  part: FortunePartSchema,
  emptyBoard: () => ({}),
  maxParts: FORTUNE_MAX_PARTS,
  partWriters: 'owner-only',
}

const fortuneSync = {
  archetype: 'turn-based',
  room: fortuneRoomSpec,
  tokens: { uses: [{ id: FARM_COINS, roomId: FARM_ROOM_ID }] },
} as const

type FortuneRuntime = SyncedGameRuntime<NoChannel, typeof fortuneSync>

export { FARM_COINS, fortuneRoomSpec, fortuneSync }
export type { FortuneBoard, FortuneRuntime }

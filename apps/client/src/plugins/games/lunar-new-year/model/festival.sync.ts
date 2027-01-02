import { toTokenId, type NoChannel, type RoomSpec, type SyncedGameRuntime } from '@/kernel/sdk.ts'
import { FARM_ROOM_ID, LOTTERY_SEED_MONEY, LUNAR_MAX_PARTS } from '../constants.ts'
import {
  FestivalBoardSchema,
  FestivalPartSchema,
  createEmptyFestivalBoard,
  type FestivalBoard,
  type FestivalPart,
} from './festival.dto.ts'

const FARM_COINS = toTokenId('qq-farm.coins')

const festivalRoomSpec: RoomSpec<FestivalBoard, FestivalPart> = {
  schemaVersion: 1,
  board: FestivalBoardSchema,
  part: FestivalPartSchema,
  emptyBoard: createEmptyFestivalBoard,
  maxParts: LUNAR_MAX_PARTS,
  partWriters: 'owner-only',
}

const festivalSync = {
  archetype: 'persistent-social',
  room: festivalRoomSpec,
  tokens: {
    uses: [{ id: FARM_COINS, roomId: FARM_ROOM_ID, seedReserve: LOTTERY_SEED_MONEY }],
  },
} as const

type FestivalRuntime = SyncedGameRuntime<NoChannel, typeof festivalSync>

export { FARM_COINS, festivalRoomSpec, festivalSync }
export type { FestivalRuntime }

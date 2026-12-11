import type { SyncManifest, SyncedGameRuntime } from '@/kernel/sdk.ts'
import type { FarmChannel } from './channel.types.ts'
import { ROOM_LIMITS } from './model/constants.ts'
import { FarmBoardSchema, FarmPartSchema, type FarmBoard, type FarmPart } from './model/sync.dto.ts'
import {
  emptyFarmBoard,
  farmBoardFromLegacy,
  legacyFarmBalances,
  legacyFarmPart,
} from './model/sync.helper.ts'
import { FARM_TOKEN_CAPS, FARM_TOKEN_IDS } from './model/tokens.catalog.ts'

const farmSync = {
  archetype: 'persistent-social',
  room: {
    schemaVersion: 2,
    board: FarmBoardSchema,
    part: FarmPartSchema,
    emptyBoard: emptyFarmBoard,
    maxParts: ROOM_LIMITS.maxPlayers,
    partWriters: 'any-member',
    legacy: {
      readPart: legacyFarmPart,
      readBoard: farmBoardFromLegacy,
      readBalances: legacyFarmBalances,
    },
  },
  tokens: {
    issues: [
      { id: FARM_TOKEN_IDS.coins, label: 'Farm Coins', max: FARM_TOKEN_CAPS[FARM_TOKEN_IDS.coins] },
      {
        id: FARM_TOKEN_IDS.vouchers,
        label: 'T3 Vouchers',
        max: FARM_TOKEN_CAPS[FARM_TOKEN_IDS.vouchers],
      },
    ],
  },
} satisfies SyncManifest<FarmBoard, FarmPart>

type FarmRuntime = SyncedGameRuntime<FarmChannel, typeof farmSync>

export { farmSync }
export type { FarmRuntime }

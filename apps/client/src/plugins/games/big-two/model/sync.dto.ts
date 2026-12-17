import { BIG_TWO_PLUGIN_ID, FARM_ROOM, ROOM_DOC } from './constants.ts'
import { tableReserves } from './table.reducer.ts'
import type { TableState } from './table.dto.ts'

interface BigTwoSyncSpec {
  gameId: string
  schemaVersion: number
  reserves(table: TableState | null): number
  tokens: {
    uses: readonly {
      gameId: string
      roomId: string
      token: string
      reasons: readonly string[]
    }[]
  }
}

const BIG_TWO_SYNC: BigTwoSyncSpec = {
  gameId: BIG_TWO_PLUGIN_ID,
  schemaVersion: ROOM_DOC.schemaVersion,
  reserves: tableReserves,
  tokens: {
    uses: [
      {
        gameId: FARM_ROOM.gameId,
        roomId: FARM_ROOM.roomId,
        token: 'coins',
        reasons: ['big-two buy-in', 'big-two top-up', 'big-two cash-out', 'big-two collect'],
      },
    ],
  },
}

export { BIG_TWO_SYNC }
export type { BigTwoSyncSpec }

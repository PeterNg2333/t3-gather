import * as z from 'zod/mini'
import { SERVER_TIME, type DataPort, type DocRef, type Dispose } from '@/kernel/sdk.ts'
import { BIG_TWO_PLUGIN_ID, FARM_ROOM, ROOM_DOC } from '@/plugins/games/big-two/model/constants.ts'
import {
  collectUnclaimed,
  leaveTable,
  openTable,
  sitDown,
  topUp,
  type Actor,
} from '@/plugins/games/big-two/model/table.reducer.ts'
import { readTable, type TableState } from '@/plugins/games/big-two/model/table.dto.ts'

interface Player {
  uid: string
  name: string
}

type TableChange = (
  table: TableState | null,
  actor: Actor,
) => { table: TableState; farmDelta: number }

const farmPlayers = z.object({
  players: z.record(z.string(), z.object({ coins: z.int().check(z.gte(0)) })),
})

const roomRef = (gameId: string, roomId: string): DocRef<'gameRooms'> => ({
  collection: 'gameRooms',
  id: `${gameId}${ROOM_DOC.separator}${roomId}`,
})

const FARM_REF = roomRef(FARM_ROOM.gameId, FARM_ROOM.roomId)

const readFarmCoins = (state: unknown, uid: string): number | null => {
  const result = z.safeParse(farmPlayers, state)
  return result.success ? (result.data.players[uid]?.coins ?? null) : null
}

const watchFarmCoins = (
  data: DataPort,
  uid: string,
  receive: (coins: number | null) => void,
  fail: (error: Error) => void,
): Dispose =>
  data.watchDoc(FARM_REF, (doc) => receive(doc ? readFarmCoins(doc.state, uid) : null), fail)

class Bankroll {
  constructor(
    private readonly data: DataPort,
    private readonly me: Player,
    private readonly now: () => number,
  ) {}

  open(tableId: string, options: { name: string; pointValue: number; buyIn: number }) {
    return this.transfer(tableId, (current, actor) => {
      const opened = openTable(current, options, actor)
      return {
        table: sitDown(opened, { seat: 0, buyIn: options.buyIn }, actor),
        farmDelta: -options.buyIn,
      }
    })
  }

  sit(tableId: string, options: { seat: number; buyIn: number }) {
    return this.transfer(tableId, (current, actor) => ({
      table: sitDown(current, options, actor),
      farmDelta: -options.buyIn,
    }))
  }

  topUp(tableId: string, amount: number) {
    return this.transfer(tableId, (current, actor) => ({
      table: topUp(current, { amount }, actor),
      farmDelta: -amount,
    }))
  }

  leave(tableId: string) {
    return this.transfer(tableId, (current, actor) => {
      const result = leaveTable(current, actor)
      return { table: result.table, farmDelta: result.cashOut }
    })
  }

  collect(tableId: string) {
    return this.transfer(tableId, (current, actor) => {
      const result = collectUnclaimed(current, actor)
      return { table: result.table, farmDelta: result.amount }
    })
  }

  private transfer(tableId: string, change: TableChange): Promise<void> {
    const tableRef = roomRef(BIG_TWO_PLUGIN_ID, tableId)
    const { uid } = this.me
    return this.data.transact(async (transaction) => {
      const tableDoc = await transaction.get(tableRef)
      const farmDoc = await transaction.get(FARM_REF)
      const coins = farmDoc ? readFarmCoins(farmDoc.state, uid) : null
      if (!farmDoc || coins === null) {
        throw new Error('Open the Farm once to get your starting coins, then come back.')
      }
      const actor = { uid, name: this.me.name, now: this.now() }
      const result = change(readTable(tableDoc?.state ?? null), actor)
      const balance = coins + result.farmDelta
      if (!Number.isSafeInteger(balance) || balance < 0) {
        throw new Error(`You only have ${coins} farm coins.`)
      }
      transaction.set(tableRef, {
        gameId: BIG_TWO_PLUGIN_ID,
        roomId: tableId,
        schemaVersion: ROOM_DOC.schemaVersion,
        revision: (tableDoc?.revision ?? 0) + 1,
        updatedAt: SERVER_TIME,
        updatedBy: uid,
        state: result.table as unknown as Record<string, unknown>,
      })
      transaction.merge(FARM_REF, {
        revision: farmDoc.revision + 1,
        updatedAt: SERVER_TIME,
        updatedBy: uid,
        state: { players: { [uid]: { coins: balance } } },
      })
    })
  }
}

export { Bankroll, readFarmCoins, watchFarmCoins }

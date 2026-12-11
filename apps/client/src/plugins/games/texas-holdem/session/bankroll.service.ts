import { FARM_COINS, type HoldemRuntime } from '../model/sync.dto.ts'
import type { Blinds, TableState } from '../model/table.dto.ts'
import { leaveTable, openTable, sitDown, type Actor } from '../model/table.reducer.ts'

interface Player {
  uid: string
  name: string
}

type TableChange = (
  table: TableState | null,
  actor: Actor,
) => { table: TableState; farmDelta: number }

class Bankroll {
  constructor(
    private readonly rooms: HoldemRuntime['rooms'],
    private readonly me: Player,
  ) {}

  open(tableId: string, options: { name: string; blinds: Blinds; seat: number; buyIn: number }) {
    return this.transfer(tableId, (current, actor) => {
      const opened = openTable(current, options, actor)
      return { table: sitDown(opened, options, actor), farmDelta: -options.buyIn }
    })
  }

  sit(tableId: string, options: { seat: number; buyIn: number }) {
    return this.transfer(tableId, (current, actor) => ({
      table: sitDown(current, options, actor),
      farmDelta: -options.buyIn,
    }))
  }

  leave(tableId: string) {
    return this.transfer(tableId, (current, actor) => {
      const result = leaveTable(current, actor)
      return { table: result.table, farmDelta: result.cashOut }
    })
  }

  private transfer(tableId: string, change: TableChange): Promise<void> {
    const { uid } = this.me
    return this.rooms.open(tableId).transact(
      [],
      (view, turn) => {
        const coins = view.balance(uid, FARM_COINS)
        if (coins === null) {
          throw new Error('Open the Farm once to get your starting coins, then come back.')
        }
        const result = change(view.board.table, { uid, name: this.me.name, now: turn.now })
        const balance = coins + result.farmDelta
        if (!Number.isSafeInteger(balance) || balance < 0) {
          throw new Error(`You only have ${coins} farm coins.`)
        }
        return {
          board: { table: result.table },
          tokens: [
            {
              ownerUid: uid,
              tokenId: FARM_COINS,
              delta: result.farmDelta,
              reason: 'table transfer',
            },
          ],
        }
      },
      { tokens: [{ ownerUid: uid, tokenId: FARM_COINS }] },
    )
  }
}

export { Bankroll }

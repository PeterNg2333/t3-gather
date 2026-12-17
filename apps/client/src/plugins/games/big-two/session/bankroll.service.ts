import { FARM_COINS, type BigTwoRuntime } from '@/plugins/games/big-two/model/sync.dto.ts'
import {
  collectUnclaimed,
  leaveTable,
  openTable,
  sitDown,
  topUp,
  type Actor,
} from '@/plugins/games/big-two/model/table.reducer.ts'
import type { TableState } from '@/plugins/games/big-two/model/table.dto.ts'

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
    private readonly rooms: BigTwoRuntime['rooms'],
    private readonly me: Player,
  ) {}

  open(tableId: string, options: { name: string; pointValue: number; buyIn: number }) {
    return this.transfer('big-two buy-in', tableId, (current, actor) => {
      const opened = openTable(current, options, actor)
      return {
        table: sitDown(opened, { seat: 0, buyIn: options.buyIn }, actor),
        farmDelta: -options.buyIn,
      }
    })
  }

  sit(tableId: string, options: { seat: number; buyIn: number }) {
    return this.transfer('big-two buy-in', tableId, (current, actor) => ({
      table: sitDown(current, options, actor),
      farmDelta: -options.buyIn,
    }))
  }

  topUp(tableId: string, amount: number) {
    return this.transfer('big-two top-up', tableId, (current, actor) => ({
      table: topUp(current, { amount }, actor),
      farmDelta: -amount,
    }))
  }

  leave(tableId: string) {
    return this.transfer('big-two cash-out', tableId, (current, actor) => {
      const result = leaveTable(current, actor)
      return { table: result.table, farmDelta: result.cashOut }
    })
  }

  collect(tableId: string) {
    return this.transfer('big-two collect', tableId, (current, actor) => {
      const result = collectUnclaimed(current, actor)
      return { table: result.table, farmDelta: result.amount }
    })
  }

  private transfer(reason: string, tableId: string, change: TableChange): Promise<void> {
    const { uid } = this.me
    return this.rooms.open(tableId).transact(
      [],
      (view, turn) => {
        const coins = view.balance(uid, FARM_COINS)
        if (coins === null) {
          throw new Error('Open the Farm once to get your starting coins, then come back.')
        }
        const actor = { uid, name: this.me.name, now: turn.now }
        const result = change(view.board.table, actor)
        const balance = coins + result.farmDelta
        if (!Number.isSafeInteger(balance) || balance < 0) {
          throw new Error(`You only have ${coins} farm coins.`)
        }
        return {
          board: { table: result.table },
          tokens: [{ ownerUid: uid, tokenId: FARM_COINS, delta: result.farmDelta, reason }],
        }
      },
      { tokens: [{ ownerUid: uid, tokenId: FARM_COINS }] },
    )
  }
}

export { Bankroll }

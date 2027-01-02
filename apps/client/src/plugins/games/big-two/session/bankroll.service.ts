import { formatCoins } from '@/plugins/games/big-two/model/coins.helper.ts'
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
) => { table: TableState; farmDelta: number; reason: string }

class Bankroll {
  constructor(
    private readonly rooms: BigTwoRuntime['rooms'],
    private readonly me: Player,
  ) {}

  open(tableId: string, options: { name: string; pointValue: number; buyIn: number }) {
    return this.transfer(tableId, (current, actor) => {
      const opened = openTable(current, options, actor)
      return {
        table: sitDown(opened, { seat: 0, buyIn: options.buyIn }, actor),
        farmDelta: -options.buyIn,
        reason: 'big-two buy-in',
      }
    })
  }

  sit(tableId: string, options: { seat: number; buyIn: number }) {
    return this.transfer(tableId, (current, actor) => ({
      table: sitDown(current, options, actor),
      farmDelta: -options.buyIn,
      reason: 'big-two buy-in',
    }))
  }

  topUp(tableId: string, amount: number) {
    return this.transfer(tableId, (current, actor) => ({
      table: topUp(current, { amount }, actor),
      farmDelta: -amount,
      reason: 'big-two top-up',
    }))
  }

  leave(tableId: string) {
    return this.transfer(tableId, (current, actor) => {
      const result = leaveTable(current, actor)
      return { table: result.table, farmDelta: result.cashOut, reason: 'big-two cash-out' }
    })
  }

  collect(tableId: string) {
    return this.transfer(tableId, (current, actor) => {
      const result = collectUnclaimed(current, actor)
      return { table: result.table, farmDelta: result.amount, reason: 'big-two collect' }
    })
  }

  private transfer(tableId: string, change: TableChange): Promise<void> {
    const { uid } = this.me
    return this.rooms.open(tableId).transact(
      [],
      (view, turn) => {
        const coins = view.balance(uid, FARM_COINS)
        if (coins === null) {
          throw new Error('請先開一次農場攞起始金幣，再返嚟。')
        }
        const result = change(view.board.table, { uid, name: this.me.name, now: turn.now })
        const balance = coins + result.farmDelta
        if (!Number.isSafeInteger(balance) || balance < 0) {
          throw new Error(`你得返 ${formatCoins(coins)} 個農場金幣。`)
        }
        return {
          board: { table: result.table },
          tokens: [
            {
              ownerUid: uid,
              tokenId: FARM_COINS,
              delta: result.farmDelta,
              reason: result.reason,
            },
          ],
        }
      },
      { tokens: [{ ownerUid: uid, tokenId: FARM_COINS }] },
    )
  }
}

export { Bankroll }

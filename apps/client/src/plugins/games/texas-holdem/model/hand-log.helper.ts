import { HISTORY_LIMITS } from './constants.ts'
import type { ActionKind, Hand, HandAction, PastHand, TableState } from './table.dto.ts'

const handPot = (hand: Hand) => hand.players.reduce((total, player) => total + player.committed, 0)

const actionsOf = (hand: Hand | null): HandAction[] => hand?.actions ?? []

const historyOf = (table: TableState | null): PastHand[] => table?.history ?? []

const recordAction = (hand: Hand, uid: string, kind: ActionKind, to: number): Hand => {
  const entry: HandAction = { street: hand.street, uid, kind, to, pot: handPot(hand) }
  return { ...hand, actions: [...actionsOf(hand), entry].slice(-HISTORY_LIMITS.actions) }
}

const wagerKind = (
  hand: Hand,
  request: 'check' | 'call' | 'raise' | 'allin',
  allIn: boolean,
): ActionKind => {
  if (allIn) return 'allin'
  if (request === 'check' || request === 'call') return request
  return hand.currentBet === 0 ? 'bet' : 'raise'
}

const archiveHand = (table: TableState, hand: Hand, endedAt: number): TableState => {
  const results = new Map(hand.results.map((result) => [result.uid, result]))
  const record: PastHand = {
    no: hand.no,
    endedAt,
    pot: handPot(hand),
    board: hand.board,
    players: hand.players.map((player) => ({
      uid: player.uid,
      name: table.seats[player.seat]?.name ?? 'Player',
      seat: player.seat,
      hole: player.hole,
      won: results.get(player.uid)?.won ?? 0,
      label: results.get(player.uid)?.label ?? 'Cancelled',
    })),
    actions: actionsOf(hand),
    summary: hand.summary,
  }
  return { ...table, history: [...historyOf(table), record].slice(-HISTORY_LIMITS.hands) }
}

export { actionsOf, archiveHand, handPot, historyOf, recordAction, wagerKind }

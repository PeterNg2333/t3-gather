import { blindIndexes, raiseLimits } from '@/plugins/games/texas-holdem/model/betting.helper.ts'
import { nameOf, potOf } from '@/plugins/games/texas-holdem/model/hand-flow.helper.ts'
import type { Hand, TableState } from '@/plugins/games/texas-holdem/model/table.dto.ts'
import { inHand } from '@/plugins/games/texas-holdem/model/table.reducer.ts'

interface MyTurn {
  canCheck: boolean
  callAmount: number
  minTo: number
  maxTo: number
  canRaise: boolean
}

const STREET_LABELS = { preflop: 'Pre-flop', flop: 'Flop', turn: 'Turn', river: 'River' }

const statusLine = (table: TableState): string => {
  const hand = table.hand
  if (!hand) return table.running ? 'Waiting for players…' : 'Waiting for the host to deal.'
  const who = (uid: string | undefined) => (uid ? nameOf(table, uid) : 'A player')
  switch (hand.phase) {
    case 'shuffle':
      return `Shuffling: ${who(hand.players[hand.shuffleTurn]?.uid)} is locking the deck…`
    case 'deal':
      return 'Dealing private cards…'
    case 'reveal':
      return `Revealing the ${STREET_LABELS[hand.street].toLowerCase()}…`
    case 'betting':
      return `${STREET_LABELS[hand.street]}: ${who(hand.players[hand.toAct ?? -1]?.uid)} to act`
    case 'showdown':
      return 'Showdown: players are showing their cards…'
    default:
      return hand.summary || 'Hand finished.'
  }
}

const myTurn = (table: TableState, uid: string): MyTurn | null => {
  const hand = table.hand
  if (!hand || hand.phase !== 'betting' || hand.toAct === null) return null
  const player = hand.players[hand.toAct]
  const seat = table.seats[player.seat]
  if (player.uid !== uid || !seat) return null
  const limits = raiseLimits(hand, player, seat.stack)
  return {
    canCheck: player.bet === hand.currentBet,
    callAmount: limits.callAmount,
    minTo: limits.minTo,
    maxTo: limits.maxTo,
    canRaise: limits.maxTo > hand.currentBet,
  }
}

const seatRole = (hand: Hand | null, seatIndex: number): string => {
  if (!hand) return ''
  const index = hand.players.findIndex((player) => player.seat === seatIndex)
  if (index < 0) return ''
  const blinds = blindIndexes(hand.players.length)
  const roles = [
    index === 0 ? 'Dealer' : '',
    index === blinds.small ? 'SB' : '',
    index === blinds.big ? 'BB' : '',
  ]
  return roles.filter(Boolean).join(' · ')
}

const initialOf = (name: string) => Array.from(name.trim())[0]?.toUpperCase() ?? '?'

const mySeat = (table: TableState | null, uid: string) =>
  table ? table.seats.findIndex((seat) => seat?.uid === uid) : -1

const canLeave = (table: TableState, uid: string) => !inHand(table, uid)

const potLabel = (hand: Hand | null) => (hand ? potOf(hand) : 0)

const secondsLeft = (hand: Hand | null, clock: number) =>
  hand && hand.phase !== 'done' ? Math.max(0, Math.ceil((hand.deadline - clock) / 1000)) : null

export {
  STREET_LABELS,
  canLeave,
  initialOf,
  mySeat,
  myTurn,
  potLabel,
  seatRole,
  secondsLeft,
  statusLine,
}
export type { MyTurn }

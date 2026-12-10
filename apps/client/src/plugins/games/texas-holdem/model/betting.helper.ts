import type { Hand, HandPlayer, Street } from './table.dto.ts'

type BetAction = { kind: 'fold' | 'check' | 'call' | 'allin' } | { kind: 'raise'; to: number }

const STREETS: readonly Street[] = ['preflop', 'flop', 'turn', 'river']
const BOARD_SLOTS: Record<Exclude<Street, 'preflop'>, readonly number[]> = {
  flop: [0, 1, 2],
  turn: [3],
  river: [4],
}

const canAct = (player: HandPlayer) => !player.folded && !player.allIn
const live = (hand: Hand) => hand.players.filter((player) => !player.folded)

const blindIndexes = (count: number) => (count === 2 ? { small: 0, big: 1 } : { small: 1, big: 2 })

const firstToAct = (count: number, street: Street) => {
  if (count === 2) return street === 'preflop' ? 0 : 1
  return street === 'preflop' ? 3 % count : 1
}

const owes = (hand: Hand, player: HandPlayer) => player.bet < hand.currentBet

const needsTurn = (hand: Hand, player: HandPlayer) =>
  canAct(player) && (!player.acted || owes(hand, player))

const nextActor = (hand: Hand, from: number): number | null => {
  const count = hand.players.length
  for (let step = 1; step <= count; step += 1) {
    const index = (from + step) % count
    if (needsTurn(hand, hand.players[index])) return index
  }
  return null
}

const roundNeeded = (hand: Hand) => {
  const active = hand.players.filter(canAct)
  return active.length >= 2 || (active.length === 1 && owes(hand, active[0]))
}

const nextStreet = (street: Street): Street | null => STREETS[STREETS.indexOf(street) + 1] ?? null

const boardPositions = (hand: Hand, street: Exclude<Street, 'preflop'>) =>
  BOARD_SLOTS[street].map((slot) => hand.players.length * 2 + slot)

const unrevealedBoardPositions = (hand: Hand) => {
  const start = hand.players.length * 2 + hand.board.length
  return Array.from({ length: 5 - hand.board.length }, (_, index) => start + index)
}

const raiseLimits = (hand: Hand, player: HandPlayer, stack: number) => {
  const maxTo = player.bet + stack
  const minTo = Math.min(hand.currentBet + hand.minRaise, maxTo)
  return { minTo, maxTo, callAmount: Math.min(hand.currentBet - player.bet, stack) }
}

export {
  blindIndexes,
  boardPositions,
  canAct,
  firstToAct,
  live,
  needsTurn,
  nextActor,
  nextStreet,
  owes,
  raiseLimits,
  roundNeeded,
  unrevealedBoardPositions,
}
export type { BetAction }

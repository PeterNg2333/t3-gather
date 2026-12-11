import {
  canAct,
  nextActor,
  raiseLimits,
  unrevealedBoardPositions,
  type BetAction,
} from './betting.helper.ts'
import { TIMING } from './constants.ts'
import { applyKey } from './deck-lock.helper.ts'
import { StaleActionError, advance } from './hand-flow.helper.ts'
import { recordAction, wagerKind } from './hand-log.helper.ts'
import type { Actor } from './table.reducer.ts'
import type { Hand, HandPlayer, Seat, TableState } from './table.dto.ts'

interface Wager {
  player: HandPlayer
  stack: number
  currentBet: number
  minRaise: number
  reopened: boolean
}

const releaseBoard = (hand: Hand, uid: string, unlock: bigint | null): Hand => {
  if (unlock === null) return hand
  const positions = new Set(unrevealedBoardPositions(hand))
  const deck = hand.deck.map((card, position) =>
    positions.has(position) && card.locks.includes(uid)
      ? { c: applyKey(card.c, unlock), locks: card.locks.filter((lock) => lock !== uid) }
      : card,
  )
  return { ...hand, deck }
}

const putChips = (hand: Hand, player: HandPlayer, stack: number, to: number): Wager => {
  const paid = to - player.bet
  if (paid < 0 || paid > stack) throw new Error('You do not have enough chips for that bet.')
  const raiseBy = to - hand.currentBet
  const fullRaise = raiseBy >= hand.minRaise
  return {
    player: {
      ...player,
      bet: to,
      committed: player.committed + paid,
      allIn: paid === stack,
      acted: true,
    },
    stack: stack - paid,
    currentBet: Math.max(hand.currentBet, to),
    minRaise: fullRaise ? raiseBy : hand.minRaise,
    reopened: raiseBy > 0,
  }
}

const wagerFor = (hand: Hand, player: HandPlayer, stack: number, action: BetAction): Wager => {
  const limits = raiseLimits(hand, player, stack)
  if (action.kind === 'check') {
    if (player.bet !== hand.currentBet) throw new Error('You cannot check. Call, raise, or fold.')
    return putChips(hand, player, stack, player.bet)
  }
  if (action.kind === 'call') return putChips(hand, player, stack, player.bet + limits.callAmount)
  if (action.kind === 'allin') return putChips(hand, player, stack, limits.maxTo)
  if (action.kind === 'raise') {
    const valid =
      Number.isInteger(action.to) &&
      action.to > hand.currentBet &&
      action.to <= limits.maxTo &&
      (action.to >= limits.minTo || action.to === limits.maxTo)
    if (!valid) throw new Error(`Raise to between ${limits.minTo} and ${limits.maxTo}.`)
    return putChips(hand, player, stack, action.to)
  }
  throw new Error('Unknown action.')
}

const applyFold = (hand: Hand, index: number, uid: string, unlock: bigint | null): Hand => {
  const players = hand.players.map((player, at) =>
    at === index ? { ...player, folded: true, acted: true } : player,
  )
  return releaseBoard({ ...hand, players }, uid, unlock)
}

const applyWager = (hand: Hand, index: number, wager: Wager): Hand => {
  const players = hand.players.map((player, at) => {
    if (at === index) return wager.player
    return wager.reopened && canAct(player) ? { ...player, acted: false } : player
  })
  return { ...hand, players, currentBet: wager.currentBet, minRaise: wager.minRaise }
}

const act = (
  table: TableState,
  action: BetAction,
  actor: Actor,
  unlock: bigint | null,
): TableState => {
  const hand = table.hand
  if (!hand || hand.phase !== 'betting' || hand.toAct === null) throw new StaleActionError()
  const index = hand.toAct
  const player = hand.players[index]
  if (player.uid !== actor.uid) throw new StaleActionError()
  const seat = table.seats[player.seat] as Seat
  let seats = table.seats
  let next: Hand
  if (action.kind === 'fold') {
    next = recordAction(applyFold(hand, index, actor.uid, unlock), actor.uid, 'fold', player.bet)
  } else {
    const wager = wagerFor(hand, player, seat.stack, action)
    const kind = wagerKind(hand, action.kind, wager.player.allIn)
    next = recordAction(applyWager(hand, index, wager), actor.uid, kind, wager.player.bet)
    seats = table.seats.map((current, at) =>
      at === player.seat ? { ...seat, stack: wager.stack } : current,
    )
  }
  const toAct = nextActor(next, index)
  const moved: Hand = { ...next, toAct, deadline: actor.now + TIMING.actionMs }
  return advance({ ...table, seats, updatedAt: actor.now }, moved, actor.now)
}

export { act, releaseBoard }

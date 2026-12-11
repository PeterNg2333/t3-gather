import {
  boardPositions,
  firstToAct,
  live,
  nextActor,
  nextStreet,
  roundNeeded,
} from './betting.helper.ts'
import { TEXT_LIMITS, TIMING } from './constants.ts'
import { decodeCard } from './deck-lock.helper.ts'
import { archiveHand, handPot } from './hand-log.helper.ts'
import { bestScore, describeScore } from './hand-rank.helper.ts'
import { splitPots } from './pots.helper.ts'
import type { Hand, HandResult, Street, TableState } from './table.dto.ts'

class StaleActionError extends Error {}

const withLog = (table: TableState, line: string): TableState => ({
  ...table,
  log: [...table.log, line.slice(0, 240)].slice(-TEXT_LIMITS.log),
})

const nameOf = (table: TableState, uid: string) =>
  table.seats.find((seat) => seat?.uid === uid)?.name ?? 'A player'

const potOf = handPot

const holeReady = (hand: Hand) =>
  hand.deck.slice(0, hand.players.length * 2).every((card, position) => {
    const owner = hand.players[Math.floor(position / 2)]
    return card.locks.length === 1 && card.locks[0] === owner.uid
  })

const resetStreet = (hand: Hand, big: number): Hand => ({
  ...hand,
  players: hand.players.map((player) => ({ ...player, bet: 0, acted: false })),
  currentBet: 0,
  minRaise: big,
})

const openBetting = (table: TableState, hand: Hand, now: number): TableState => {
  if (!roundNeeded(hand)) return completeRound(table, hand, now)
  const start = firstToAct(hand.players.length, hand.street)
  const toAct = nextActor(hand, start - 1 + hand.players.length)
  return {
    ...table,
    hand: { ...hand, phase: 'betting', toAct, deadline: now + TIMING.actionMs },
  }
}

const completeRound = (table: TableState, hand: Hand, now: number): TableState => {
  const street = nextStreet(hand.street)
  const reset = resetStreet(hand, table.blinds.big)
  if (!street) {
    const showdown: Hand = { ...reset, phase: 'showdown', toAct: null }
    return advance(table, { ...showdown, deadline: now + TIMING.showdownMs }, now)
  }
  return {
    ...table,
    hand: { ...reset, phase: 'reveal', street, toAct: null, deadline: now + TIMING.cryptoMs },
  }
}

const revealBoard = (table: TableState, hand: Hand, now: number): TableState => {
  const positions = boardPositions(hand, hand.street as Exclude<Street, 'preflop'>)
  if (positions.some((position) => hand.deck[position].locks.length > 0)) {
    return { ...table, hand }
  }
  const cards = positions.map((position) => decodeCard(hand.deck[position].c))
  return openBetting(table, { ...hand, board: [...hand.board, ...cards] }, now)
}

const handResults = (hand: Hand, payouts: Map<string, number>, showdown: boolean) =>
  hand.players.map((player): HandResult => {
    const label =
      showdown && !player.folded && player.hole
        ? describeScore(bestScore([...player.hole, ...hand.board]))
        : player.folded
          ? 'Folded'
          : 'Won uncontested'
    return { uid: player.uid, won: payouts.get(player.uid) ?? 0, label }
  })

const settle = (table: TableState, hand: Hand, now: number): TableState => {
  const contenders = live(hand)
  const showdown = contenders.length > 1
  const payouts = splitPots(
    hand.players.map((player) => ({
      uid: player.uid,
      committed: player.committed,
      folded: player.folded,
      score: showdown && player.hole ? bestScore([...player.hole, ...hand.board]) : null,
    })),
  )
  const results = handResults(hand, payouts, showdown)
  const seats = table.seats.map((seat) =>
    seat ? { ...seat, stack: seat.stack + (payouts.get(seat.uid) ?? 0) } : seat,
  )
  const winners = results.filter((result) => result.won > 0)
  const summary = winners
    .map((winner) => `${nameOf(table, winner.uid)} wins ${winner.won} (${winner.label})`)
    .join('; ')
  const done: Hand = { ...hand, phase: 'done', toAct: null, endedAt: now, results, summary }
  const archived = archiveHand({ ...table, seats, hand: done }, done, now)
  return withLog(archived, `Hand #${hand.no}: ${summary}`)
}

const advance = (table: TableState, hand: Hand, now: number): TableState => {
  if (hand.phase === 'done') return { ...table, hand }
  if (live(hand).length === 1) return settle(table, hand, now)
  if (hand.phase === 'deal') {
    return holeReady(hand) ? openBetting(table, hand, now) : { ...table, hand }
  }
  if (hand.phase === 'betting' && hand.toAct === null) return completeRound(table, hand, now)
  if (hand.phase === 'reveal') return revealBoard(table, hand, now)
  if (hand.phase === 'showdown' && live(hand).every((player) => player.hole)) {
    return settle(table, hand, now)
  }
  return { ...table, hand }
}

const blockers = (hand: Hand): string[] => {
  if (hand.phase === 'shuffle') return [hand.players[hand.shuffleTurn]?.uid ?? '']
  if (hand.phase === 'betting') return hand.toAct === null ? [] : [hand.players[hand.toAct].uid]
  if (hand.phase === 'showdown') {
    return live(hand)
      .filter((player) => !player.hole)
      .map((player) => player.uid)
  }
  const positions =
    hand.phase === 'deal'
      ? hand.deck.slice(0, hand.players.length * 2).map((_, position) => position)
      : hand.phase === 'reveal'
        ? boardPositions(hand, hand.street as Exclude<Street, 'preflop'>)
        : []
  const pending = new Set<string>()
  for (const position of positions) {
    const owner = hand.phase === 'deal' ? hand.players[Math.floor(position / 2)].uid : ''
    for (const uid of hand.deck[position].locks) if (uid !== owner) pending.add(uid)
  }
  return [...pending]
}

const cancelHand = (table: TableState, hand: Hand, stalled: readonly string[], now: number) => {
  const refunds = new Map(hand.players.map((player) => [player.uid, player.committed]))
  const seats = table.seats.map((seat) =>
    seat
      ? {
          ...seat,
          stack: seat.stack + (refunds.get(seat.uid) ?? 0),
          sittingOut: seat.sittingOut || stalled.includes(seat.uid),
        }
      : seat,
  )
  const names = stalled.map((uid) => nameOf(table, uid)).join(', ') || 'A player'
  const summary = `Hand cancelled: ${names} did not respond. All bets were returned.`
  const done: Hand = { ...hand, phase: 'done', toAct: null, endedAt: now, results: [], summary }
  const archived = archiveHand({ ...table, seats, hand: done }, done, now)
  return withLog(archived, `Hand #${hand.no}: ${summary}`)
}

export { StaleActionError, advance, blockers, cancelHand, nameOf, potOf, withLog }

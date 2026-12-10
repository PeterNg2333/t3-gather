import { boardPositions, unrevealedBoardPositions } from './betting.helper.ts'
import { BOARD_SIZE, DECK_SIZE, TIMING } from './constants.ts'
import { applyKey, decodeCard, isPermutation, unlockKey } from './deck-lock.helper.ts'
import { StaleActionError, advance } from './hand-flow.helper.ts'
import type { Actor } from './table.reducer.ts'
import type { DeckCard, Hand, Street, TableState } from './table.dto.ts'

type CryptoStep = 'shuffle' | 'unlock' | 'reveal'

const holePositions = (index: number) => [index * 2, index * 2 + 1]

const positionsToUnlock = (hand: Hand, uid: string): number[] => {
  const index = hand.players.findIndex((player) => player.uid === uid)
  if (index < 0) return []
  const holes = holePositions(index)
  const candidates =
    hand.phase === 'deal'
      ? hand.deck.slice(0, hand.players.length * 2).map((_, position) => position)
      : hand.phase === 'reveal'
        ? boardPositions(hand, hand.street as Exclude<Street, 'preflop'>)
        : []
  const released = hand.players[index].folded ? unrevealedBoardPositions(hand) : []
  return [...new Set([...candidates, ...released])].filter(
    (position) => !holes.includes(position) && hand.deck[position]?.locks.includes(uid),
  )
}

const pendingStep = (table: TableState | null, uid: string): CryptoStep | null => {
  const hand = table?.hand
  if (!hand || hand.phase === 'done') return null
  const index = hand.players.findIndex((player) => player.uid === uid)
  if (index < 0) return null
  if (hand.phase === 'shuffle') return hand.shuffleTurn === index ? 'shuffle' : null
  if (positionsToUnlock(hand, uid).length) return 'unlock'
  const player = hand.players[index]
  return hand.phase === 'showdown' && !player.folded && !player.hole ? 'reveal' : null
}

const shuffleDeck = (
  table: TableState,
  actor: Actor,
  key: bigint,
  order: readonly number[],
): TableState => {
  const hand = table.hand
  if (pendingStep(table, actor.uid) !== 'shuffle' || !hand) throw new StaleActionError()
  if (!isPermutation(order, DECK_SIZE) || hand.deck.length !== DECK_SIZE) {
    throw new Error('The shuffle was not valid.')
  }
  const deck = order.map((from): DeckCard => ({
    c: applyKey(hand.deck[from].c, key),
    locks: [...hand.deck[from].locks, actor.uid],
  }))
  const shuffleTurn = hand.shuffleTurn + 1
  const last = shuffleTurn === hand.players.length
  const next: Hand = last
    ? {
        ...hand,
        shuffleTurn,
        phase: 'deal',
        deck: deck.slice(0, hand.players.length * 2 + BOARD_SIZE),
        deadline: actor.now + TIMING.cryptoMs,
      }
    : { ...hand, shuffleTurn, deck, deadline: actor.now + TIMING.cryptoMs }
  return { ...table, hand: next, updatedAt: actor.now }
}

const unlockCards = (table: TableState, actor: Actor, key: bigint): TableState => {
  const hand = table.hand
  if (!hand) throw new StaleActionError()
  const positions = new Set(positionsToUnlock(hand, actor.uid))
  if (!positions.size) throw new StaleActionError()
  const inverse = unlockKey(key)
  const deck = hand.deck.map((card, position) =>
    positions.has(position)
      ? { c: applyKey(card.c, inverse), locks: card.locks.filter((lock) => lock !== actor.uid) }
      : card,
  )
  return advance({ ...table, updatedAt: actor.now }, { ...hand, deck }, actor.now)
}

const readHole = (hand: Hand, uid: string, key: bigint): number[] | null => {
  const index = hand.players.findIndex((player) => player.uid === uid)
  if (index < 0 || hand.phase === 'shuffle') return null
  const cards = holePositions(index).map((position) => hand.deck[position])
  if (cards.some((card) => !card || card.locks.length !== 1 || card.locks[0] !== uid)) return null
  try {
    const inverse = unlockKey(key)
    return cards.map((card) => decodeCard(applyKey(card.c, inverse)))
  } catch {
    return null
  }
}

const revealHole = (table: TableState, actor: Actor, key: bigint): TableState => {
  const hand = table.hand
  if (!hand || pendingStep(table, actor.uid) !== 'reveal') throw new StaleActionError()
  const hole = readHole(hand, actor.uid, key)
  if (!hole) throw new Error('Your cards could not be unlocked on this device.')
  const players = hand.players.map((player) =>
    player.uid === actor.uid ? { ...player, hole } : player,
  )
  return advance({ ...table, updatedAt: actor.now }, { ...hand, players }, actor.now)
}

export { pendingStep, positionsToUnlock, readHole, revealHole, shuffleDeck, unlockCards }
export type { CryptoStep }

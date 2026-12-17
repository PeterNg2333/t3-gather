import { DECK_SIZE } from './constants.ts'
import { rankOf, suitOf } from './cards.catalog.ts'
import type { BigTwoOptions, Combo, ComboType } from './table.dto.ts'

interface StraightHit {
  order: number
  keyRank: number
}

const sequencesOf = (start: number, count: number, keyOf: (start: number) => number) =>
  Array.from({ length: count }, (_, offset) => {
    const begin = start + offset
    return {
      ranks: [begin, begin + 1, begin + 2, begin + 3, begin + 4],
      keyRank: keyOf(begin),
    }
  })

const STRAIGHT_SEQUENCES = {
  aceHigh: [
    { ranks: [11, 12, 0, 1, 2], keyRank: 2 },
    { ranks: [12, 0, 1, 2, 3], keyRank: 3 },
    ...sequencesOf(0, 8, (begin) => (begin === 7 ? 11 : begin + 4)),
  ],
  hk: [
    ...sequencesOf(0, 8, (begin) => (begin === 7 ? 11 : begin + 4)),
    { ranks: [12, 0, 1, 2, 3], keyRank: 3 },
    { ranks: [11, 12, 0, 1, 2], keyRank: 2 },
  ],
  noLowAce: [
    ...sequencesOf(0, 8, (begin) => (begin === 7 ? 11 : begin + 4)),
    { ranks: [8, 9, 10, 11, 12], keyRank: 12 },
  ],
} as const

const straightLookups = Object.fromEntries(
  Object.entries(STRAIGHT_SEQUENCES).map(([key, sequences]) => [
    key,
    new Map(
      sequences.map((sequence, index) => [
        [...sequence.ranks].sort((left, right) => left - right).join(','),
        { order: index + 1, keyRank: sequence.keyRank },
      ]),
    ),
  ]),
) as Record<BigTwoOptions['straightOrder'], Map<string, StraightHit>>

const CATEGORY_ORDER: Record<ComboType, number> = {
  single: 0,
  pair: 0,
  triple: 0,
  straight: 1,
  flush: 2,
  fullHouse: 3,
  fourOfAKind: 4,
  straightFlush: 5,
}

const COMBO_NAMES: Record<ComboType, string> = {
  single: 'Single 單張',
  pair: 'Pair 一對',
  triple: 'Triple 三條',
  straight: 'Straight 蛇',
  flush: 'Flush 花',
  fullHouse: 'Full house 俘虜',
  fourOfAKind: 'Four of a kind 四條',
  straightFlush: 'Straight flush 同花順',
}

const compareKeys = (left: readonly number[], right: readonly number[]) => {
  const length = Math.max(left.length, right.length)
  for (let index = 0; index < length; index += 1) {
    const delta = (left[index] ?? 0) - (right[index] ?? 0)
    if (delta !== 0) return delta
  }
  return 0
}

const validCards = (cards: readonly number[]) =>
  cards.length > 0 &&
  cards.length <= 5 &&
  cards.every((card) => Number.isInteger(card) && card >= 0 && card < DECK_SIZE) &&
  new Set(cards).size === cards.length

const straightOf = (ranks: readonly number[], order: BigTwoOptions['straightOrder']) => {
  const key = [...ranks].sort((left, right) => left - right).join(',')
  return straightLookups[order].get(key) ?? null
}

const countsByRank = (ranks: readonly number[]) => {
  const counts = new Map<number, number>()
  for (const rank of ranks) counts.set(rank, (counts.get(rank) ?? 0) + 1)
  return counts
}

const classifyFive = (
  cards: readonly number[],
  ranks: readonly number[],
  options: BigTwoOptions,
): Combo | null => {
  const suits = cards.map(suitOf)
  const flush = suits.every((suit) => suit === suits[0])
  const straight = straightOf(ranks, options.straightOrder)
  const keySuit = straight
    ? (suits[ranks.findIndex((rank) => rank === straight.keyRank)] ?? suits[0])
    : 0
  if (straight && flush) {
    return { size: 5, type: 'straightFlush', key: [straight.order, keySuit] }
  }
  const counts = countsByRank(ranks)
  const orderedRanks = [...ranks].sort((left, right) => right - left)
  const quad = [...counts.entries()].find(([, count]) => count === 4)?.[0]
  if (quad !== undefined) return { size: 5, type: 'fourOfAKind', key: [quad] }
  const triple = [...counts.entries()].find(([, count]) => count === 3)?.[0]
  const pair = [...counts.entries()].find(([, count]) => count === 2)?.[0]
  if (triple !== undefined && pair !== undefined) {
    return { size: 5, type: 'fullHouse', key: [triple] }
  }
  if (flush) {
    const key =
      options.flushCompare === 'rankFirst'
        ? [...orderedRanks, suits[0]]
        : [suits[0], ...orderedRanks]
    return { size: 5, type: 'flush', key }
  }
  if (straight) return { size: 5, type: 'straight', key: [straight.order, keySuit] }
  return null
}

const classify = (cards: readonly number[], options: BigTwoOptions): Combo | null => {
  if (!validCards(cards)) return null
  const ranks = cards.map(rankOf)
  if (cards.length === 1) return { size: 1, type: 'single', key: [cards[0]] }
  if (cards.length === 2) {
    if (ranks[0] !== ranks[1]) return null
    return {
      size: 2,
      type: 'pair',
      key: [ranks[0], Math.max(suitOf(cards[0]), suitOf(cards[1]))],
    }
  }
  if (cards.length === 3) {
    if (!ranks.every((rank) => rank === ranks[0])) return null
    return { size: 3, type: 'triple', key: [ranks[0]] }
  }
  if (cards.length === 5) return classifyFive(cards, ranks, options)
  return null
}

const beats = (next: Combo, top: Combo): boolean => {
  if (next.size !== top.size) return false
  if (next.size === 5) {
    const nextCategory = CATEGORY_ORDER[next.type]
    const topCategory = CATEGORY_ORDER[top.type]
    if (nextCategory !== topCategory) return nextCategory > topCategory
  }
  return compareKeys(next.key, top.key) > 0
}

const compareCombos = (left: Combo, right: Combo): number => {
  if (left.size !== right.size) return left.size - right.size
  if (left.size === 5) {
    const delta = CATEGORY_ORDER[left.type] - CATEGORY_ORDER[right.type]
    if (delta !== 0) return delta
  }
  return compareKeys(left.key, right.key)
}

const comboName = (combo: Combo) => COMBO_NAMES[combo.type]

export { CATEGORY_ORDER, COMBO_NAMES, beats, classify, comboName, compareCombos, compareKeys }

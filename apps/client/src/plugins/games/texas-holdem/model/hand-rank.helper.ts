import { CATEGORY_NAMES, RANK_NAMES, rankOf, suitOf } from './cards.catalog.ts'

type HandScore = readonly number[]

const CATEGORY = {
  high: 0,
  pair: 1,
  twoPair: 2,
  trips: 3,
  straight: 4,
  flush: 5,
  fullHouse: 6,
  quads: 7,
  straightFlush: 8,
} as const
const ACE = 12
const WHEEL_HIGH = 3

const straightHigh = (ranks: readonly number[]): number | null => {
  const unique = [...new Set(ranks)].sort((a, b) => b - a)
  if (unique.length !== 5) return null
  if (unique[0] - unique[4] === 4) return unique[0]
  const wheel = unique[0] === ACE && unique[1] === WHEEL_HIGH && unique[4] === 0
  return wheel ? WHEEL_HIGH : null
}

const groupRanks = (ranks: readonly number[]) => {
  const counts = new Map<number, number>()
  for (const rank of ranks) counts.set(rank, (counts.get(rank) ?? 0) + 1)
  return [...counts.entries()]
    .map(([rank, count]) => ({ rank, count }))
    .sort((a, b) => b.count - a.count || b.rank - a.rank)
}

const groupCategory = (sizes: string): number => {
  if (sizes === '41') return CATEGORY.quads
  if (sizes === '32') return CATEGORY.fullHouse
  if (sizes === '311') return CATEGORY.trips
  if (sizes === '221') return CATEGORY.twoPair
  if (sizes === '2111') return CATEGORY.pair
  return CATEGORY.high
}

const scoreFive = (cards: readonly number[]): HandScore => {
  const ranks = cards.map(rankOf)
  const flush = new Set(cards.map(suitOf)).size === 1
  const high = straightHigh(ranks)
  if (high !== null) return [flush ? CATEGORY.straightFlush : CATEGORY.straight, high]
  const groups = groupRanks(ranks)
  const ordered = groups.map((group) => group.rank)
  if (flush) return [CATEGORY.flush, ...ordered]
  return [groupCategory(groups.map((group) => group.count).join('')), ...ordered]
}

const compareScores = (left: HandScore, right: HandScore): number => {
  const length = Math.max(left.length, right.length)
  for (let index = 0; index < length; index += 1) {
    const diff = (left[index] ?? -1) - (right[index] ?? -1)
    if (diff !== 0) return diff
  }
  return 0
}

const combinations = (cards: readonly number[], size: number): number[][] => {
  if (size === 0) return [[]]
  if (cards.length < size) return []
  const [first, ...rest] = cards
  const withFirst = combinations(rest, size - 1).map((combo) => [first, ...combo])
  return [...withFirst, ...combinations(rest, size)]
}

const bestScore = (cards: readonly number[]): HandScore => {
  if (cards.length < 5) throw new Error('A poker hand needs at least five cards.')
  let best: HandScore | null = null
  for (const combo of combinations(cards, 5)) {
    const score = scoreFive(combo)
    if (!best || compareScores(score, best) > 0) best = score
  }
  return best ?? []
}

const plural = (rank: number) => {
  const label = RANK_NAMES[rank] ?? 'Card'
  return label === 'Six' ? 'Sixes' : `${label}s`
}

const describeScore = (score: HandScore): string => {
  const category = CATEGORY_NAMES[score[0]] ?? 'Hand'
  const top = RANK_NAMES[score[1]]
  if (score[0] === CATEGORY.high) return `${category}, ${top}`
  if (score[0] === CATEGORY.straight || score[0] === CATEGORY.straightFlush) {
    return `${category}, ${top} high`
  }
  if (score[0] === CATEGORY.fullHouse)
    return `${category}, ${plural(score[1])} full of ${plural(score[2])}`
  if (score[0] === CATEGORY.flush) return `${category}, ${top} high`
  return `${category}, ${plural(score[1])}`
}

export { bestScore, compareScores, describeScore, scoreFive }
export type { HandScore }

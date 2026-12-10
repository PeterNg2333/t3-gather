import { compareScores, type HandScore } from './hand-rank.helper.ts'

interface Contender {
  uid: string
  committed: number
  folded: boolean
  score: HandScore | null
}

const oddChipOrder = <T>(items: readonly T[]) =>
  items.length > 1 ? [...items.slice(1), items[0]] : [...items]

const bestOf = (eligible: readonly Contender[]): Contender[] => {
  let winners: Contender[] = []
  for (const player of eligible) {
    const diff = winners.length ? compareScores(player.score ?? [], winners[0].score ?? []) : 1
    if (diff > 0) winners = [player]
    else if (diff === 0) winners.push(player)
  }
  return winners
}

const award = (payouts: Map<string, number>, winners: readonly Contender[], amount: number) => {
  const share = Math.floor(amount / winners.length)
  let remainder = amount - share * winners.length
  for (const winner of winners) {
    const extra = remainder > 0 ? 1 : 0
    remainder -= extra
    payouts.set(winner.uid, (payouts.get(winner.uid) ?? 0) + share + extra)
  }
}

const splitPots = (players: readonly Contender[]): Map<string, number> => {
  const payouts = new Map<string, number>()
  const ordered = oddChipOrder(players)
  const contenders = ordered.filter((player) => !player.folded)
  const levels = [...new Set(contenders.map((player) => player.committed))]
    .filter((level) => level > 0)
    .sort((a, b) => a - b)
  let previous = 0
  let lastWinners: Contender[] = contenders.slice(0, 1)
  for (const level of levels) {
    const slice = ordered.reduce(
      (total, player) =>
        total + Math.min(player.committed, level) - Math.min(player.committed, previous),
      0,
    )
    lastWinners = bestOf(contenders.filter((player) => player.committed >= level))
    award(payouts, lastWinners, slice)
    previous = level
  }
  const leftover = ordered.reduce(
    (total, player) => total + Math.max(0, player.committed - previous),
    0,
  )
  if (leftover > 0 && lastWinners.length) award(payouts, lastWinners, leftover)
  return payouts
}

export { splitPots }
export type { Contender }

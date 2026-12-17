import { MAX_SEATS } from '@/plugins/games/big-two/model/constants.ts'
import type { Game } from '@/plugins/games/big-two/model/table.dto.ts'

type TrailEntry = { kind: 'play'; cards: number[] } | { kind: 'pass' }

const roundTrail = (game: Game | null): ReadonlyMap<string, TrailEntry> => {
  const trail = new Map<string, TrailEntry>()
  if (!game || game.phase !== 'play' || !game.topPlay) return trail
  let passes = 0
  for (const record of game.plays) {
    if (record.cards) {
      passes = 0
      trail.set(record.uid, { kind: 'play', cards: [...record.cards] })
      continue
    }
    passes += 1
    trail.set(record.uid, { kind: 'pass' })
    if (passes >= MAX_SEATS - 1) {
      passes = 0
      trail.clear()
    }
  }
  return trail
}

export { roundTrail }
export type { TrailEntry }

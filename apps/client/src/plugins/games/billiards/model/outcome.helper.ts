import type { SimEvent } from './billiards.types.ts'
import { CUE_BALL_ID } from './constants.ts'

interface ShotOutcome {
  firstHit: number | null
  pocketed: number[]
  cuePocketed: boolean
  railAfterContact: boolean
}

const firstHitOf = (events: readonly SimEvent[]): { ball: number; step: number } | null => {
  for (const event of events) {
    if (event.kind !== 'ball') continue
    if (event.a === CUE_BALL_ID) return { ball: event.b, step: event.step }
    if (event.b === CUE_BALL_ID) return { ball: event.a, step: event.step }
  }
  return null
}

const readOutcome = (events: readonly SimEvent[]): ShotOutcome => {
  const first = firstHitOf(events)
  const pocketed: number[] = []
  let cuePocketed = false
  let railAfterContact = false
  for (const event of events) {
    if (event.kind === 'pocket' && event.ball === CUE_BALL_ID) cuePocketed = true
    else if (event.kind === 'pocket') pocketed.push(event.ball)
    if (event.kind === 'cushion' && first && event.step >= first.step) railAfterContact = true
  }
  return { firstHit: first?.ball ?? null, pocketed, cuePocketed, railAfterContact }
}

export { readOutcome }
export type { ShotOutcome }

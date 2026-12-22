import type { SimEvent } from './billiards.types.ts'
import { CUE_BALL_ID } from './constants.ts'
import { OFF_TABLE_POCKET } from './simulate.helper.ts'

interface ShotOutcome {
  firstHit: number | null
  pocketed: number[]
  offTable: number[]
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
  const offTable: number[] = []
  let cuePocketed = false
  let railAfterContact = false
  for (const event of events) {
    if (event.kind === 'pocket' && event.ball === CUE_BALL_ID) cuePocketed = true
    else if (event.kind === 'pocket' && event.pocket === OFF_TABLE_POCKET) offTable.push(event.ball)
    else if (event.kind === 'pocket') pocketed.push(event.ball)
    if (event.kind === 'cushion' && first && event.step >= first.step) railAfterContact = true
  }
  return { firstHit: first?.ball ?? null, pocketed, offTable, cuePocketed, railAfterContact }
}

const readPocketMap = (events: readonly SimEvent[]): ReadonlyMap<number, number> => {
  const map = new Map<number, number>()
  for (const event of events) {
    if (event.kind === 'pocket' && event.ball !== CUE_BALL_ID) {
      map.set(event.ball, event.pocket)
    }
  }
  return map
}

export { readOutcome, readPocketMap }
export type { ShotOutcome }

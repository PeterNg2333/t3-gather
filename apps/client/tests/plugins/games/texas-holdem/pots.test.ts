import { describe, expect, it } from 'vitest'
import { splitPots } from '@/plugins/games/texas-holdem/model/pots.helper.ts'

const player = (uid: string, committed: number, score: number[] | null, folded = false) => ({
  uid,
  committed,
  folded,
  score,
})

describe('texas holdem pots', () => {
  it('pays the main pot and side pot to different winners', () => {
    const payouts = splitPots([
      player('dealer', 300, [1, 5]),
      player('short', 100, [8, 12]),
      player('big', 300, [2, 9]),
    ])
    expect(payouts.get('short')).toBe(300)
    expect(payouts.get('big')).toBe(400)
    expect(payouts.get('dealer')).toBeUndefined()
  })

  it('returns uncalled chips and keeps folded chips in the pot', () => {
    const payouts = splitPots([
      player('a', 500, [3]),
      player('b', 100, [1]),
      player('c', 50, null, true),
    ])
    expect(payouts.get('a')).toBe(650)
    expect(payouts.get('c')).toBeUndefined()
  })

  it('splits ties and gives the odd chip to the first winner left of the dealer', () => {
    const payouts = splitPots([
      player('dealer', 25, [4, 9]),
      player('sb', 25, [4, 9]),
      player('bb', 25, null, true),
    ])
    expect(payouts.get('sb')).toBe(38)
    expect(payouts.get('dealer')).toBe(37)
  })

  it('never creates or loses chips', () => {
    const players = [
      player('a', 1000, [5]),
      player('b', 250, [7]),
      player('c', 600, [7]),
      player('d', 80, null, true),
    ]
    const paid = [...splitPots(players).values()].reduce((total, chips) => total + chips, 0)
    expect(paid).toBe(1930)
  })
})

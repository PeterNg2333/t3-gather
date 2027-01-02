import { describe, expect, it } from 'vitest'
import { DEFAULT_OPTIONS } from '@/plugins/games/big-two/model/constants.ts'
import {
  buyInRange,
  coverCoins,
  coverPoints,
  multiplierFor,
  scoreGame,
} from '@/plugins/games/big-two/model/scoring.helper.ts'
import type { BigTwoOptions } from '@/plugins/games/big-two/model/table.dto.ts'

const O: BigTwoOptions = { ...DEFAULT_OPTIONS }

describe('big two scoring', () => {
  it('uses 1x for 1-9 cards, 2x for 10-12, and 4x for 13 cards', () => {
    expect([1, 9, 10, 12, 13].map((cards) => multiplierFor(cards, O))).toEqual([1, 1, 2, 2, 4])
    expect(13 * multiplierFor(13, O)).toBe(52)
    expect(coverPoints(O)).toBe(52)
  })

  it('computes cover coins and the 1x-10x buy-in range', () => {
    expect(coverCoins(10, O)).toBe(520)
    expect(buyInRange(10, O)).toEqual({ min: 520, max: 5_200 })
    expect(buyInRange(1, O)).toEqual({ min: 52, max: 520 })
    expect(buyInRange(1_000, O)).toEqual({ min: 52_000, max: 520_000 })
    expect(buyInRange(5_000, O)).toEqual({ min: 260_000, max: 2_600_000 })
    expect(buyInRange(10_000, O)).toEqual({ min: 520_000, max: 5_200_000 })
  })

  it('awards winner takes all with the worked example totaling 75 points', () => {
    const results = scoreGame(
      'a',
      [
        { uid: 'a', cardsLeft: 0 },
        { uid: 'b', cardsLeft: 3 },
        { uid: 'c', cardsLeft: 10 },
        { uid: 'd', cardsLeft: 13 },
      ],
      O,
      10,
    )
    const byUid = Object.fromEntries(results.map((result) => [result.uid, result]))
    expect(byUid.a).toMatchObject({ points: 0, net: 75, coins: 750, multiplier: 1 })
    expect(byUid.b).toMatchObject({ points: 3, net: -3, coins: -30, multiplier: 1 })
    expect(byUid.c).toMatchObject({ points: 20, net: -20, coins: -200, multiplier: 2 })
    expect(byUid.d).toMatchObject({ points: 52, net: -52, coins: -520, multiplier: 4 })
    expect(results.reduce((sum, result) => sum + result.coins, 0)).toBe(0)
  })

  it('settles pairwise with zero sum', () => {
    const results = scoreGame(
      'a',
      [
        { uid: 'a', cardsLeft: 0 },
        { uid: 'b', cardsLeft: 3 },
        { uid: 'c', cardsLeft: 10 },
        { uid: 'd', cardsLeft: 13 },
      ],
      { ...O, settlement: 'pairwise' },
      5,
    )
    expect(results.reduce((sum, result) => sum + result.net, 0)).toBe(0)
    expect(results.find((result) => result.uid === 'd')?.points).toBe(52)
  })

  it('supports the optional wide 炒 table without changing v1 defaults', () => {
    const wide: BigTwoOptions = { ...O, chaoTable: 'wide' }
    expect([7, 8, 9, 10, 12, 13].map((cards) => multiplierFor(cards, wide))).toEqual([
      1, 2, 2, 3, 3, 4,
    ])
    expect(coverPoints(wide)).toBe(52)
  })
})

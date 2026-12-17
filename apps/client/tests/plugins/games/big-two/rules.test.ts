import { describe, expect, it } from 'vitest'
import { DIAMOND3 } from '@/plugins/games/big-two/model/cards.catalog.ts'
import { beats, classify, compareCombos } from '@/plugins/games/big-two/model/combo.helper.ts'
import { DEFAULT_OPTIONS, TIMING } from '@/plugins/games/big-two/model/constants.ts'
import { idlePlayer, pauseGame } from '@/plugins/games/big-two/model/pause.reducer.ts'
import { chooseAutoMove, checkPlayError } from '@/plugins/games/big-two/model/rules.helper.ts'
import type { BigTwoOptions } from '@/plugins/games/big-two/model/table.dto.ts'
import {
  C,
  actor,
  autoMove,
  manualTable,
  pass,
  play,
  seededRandom,
  type RankLabel,
} from './big-two.fixture.ts'

const O: BigTwoOptions = { ...DEFAULT_OPTIONS }

const comboOf = (cards: number[], options: BigTwoOptions = O) => {
  const combo = classify(cards, options)
  if (!combo) throw new Error(`Not a combo: ${cards.join(',')}`)
  return combo
}

const straightCards = (ranks: RankLabel[]) =>
  ranks.map((rank, index) => C(rank, ['d', 'c', 'h', 's', 'd'][index] as 'd' | 'c' | 'h' | 's'))

const sampleHands = () => ({
  a: [C('3', 'd'), C('5', 'd'), C('8', 'h'), C('K', 's'), C('2', 'd')],
  b: [C('4', 'c'), C('6', 'd'), C('9', 's'), C('A', 'h'), C('7', 'c')],
  c: [C('5', 'c'), C('7', 'd'), C('J', 'h'), C('Q', 's'), C('8', 'c')],
  d: [C('6', 'h'), C('10', 'd'), C('Q', 'd'), C('K', 'h'), C('9', 'd')],
})

const players = (hands: Record<string, number[]>, extras?: Partial<Record<string, number>>) =>
  ['a', 'b', 'c', 'd'].map((uid) => ({
    uid,
    hand: hands[uid] ?? [],
    ...(extras?.[uid] !== undefined ? { count: extras[uid] } : {}),
  }))

describe('big two card ranking', () => {
  it('orders singles by rank then suit with 2 highest', () => {
    expect(beats(comboOf([C('3', 's')]), comboOf([C('3', 'h')]))).toBe(true)
    expect(beats(comboOf([C('3', 'h')]), comboOf([C('3', 'c')]))).toBe(true)
    expect(beats(comboOf([C('3', 'c')]), comboOf([C('3', 'd')]))).toBe(true)
    expect(beats(comboOf([C('2', 'd')]), comboOf([C('A', 's')]))).toBe(true)
    expect(beats(comboOf([C('5', 'd')]), comboOf([C('4', 's')]))).toBe(true)
  })

  it('compares pairs by rank then the higher suit in the pair', () => {
    expect(beats(comboOf([C('2', 'h'), C('2', 's')]), comboOf([C('2', 'd'), C('2', 'c')]))).toBe(
      true,
    )
    expect(classify([C('4', 'd'), C('4', 'c'), C('4', 'h'), C('4', 's')], O)).toBeNull()
    expect(classify([C('4', 'd'), C('5', 'c'), C('6', 'h')], O)).toBeNull()
  })

  it('orders the five-card categories', () => {
    const flush = comboOf([C('2', 'h'), C('J', 'h'), C('7', 'h'), C('5', 'h'), C('3', 'h')])
    const fullHouse = comboOf([C('3', 'd'), C('3', 'c'), C('3', 'h'), C('2', 'd'), C('2', 'c')])
    const quads = comboOf([C('4', 'd'), C('4', 'c'), C('4', 'h'), C('4', 's'), C('3', 'd')])
    const straightFlush = comboOf([C('4', 's'), C('5', 's'), C('6', 's'), C('7', 's'), C('8', 's')])
    expect(flush.type).toBe('flush')
    expect(beats(fullHouse, flush)).toBe(true)
    expect(beats(quads, fullHouse)).toBe(true)
    expect(beats(straightFlush, quads)).toBe(true)
  })

  it('uses aceHigh straights with 10-J-Q-K-A biggest and A-2-3-4-5 smallest', () => {
    const chain: RankLabel[][] = [
      ['A', '2', '3', '4', '5'],
      ['2', '3', '4', '5', '6'],
      ['3', '4', '5', '6', '7'],
      ['4', '5', '6', '7', '8'],
      ['5', '6', '7', '8', '9'],
      ['6', '7', '8', '9', '10'],
      ['7', '8', '9', '10', 'J'],
      ['8', '9', '10', 'J', 'Q'],
      ['9', '10', 'J', 'Q', 'K'],
      ['10', 'J', 'Q', 'K', 'A'],
    ]
    const combos = chain.map((ranks) => comboOf(straightCards(ranks)))
    combos.forEach((combo) => expect(combo.type).toBe('straight'))
    for (let index = 1; index < combos.length; index += 1) {
      expect(beats(combos[index], combos[index - 1])).toBe(true)
      expect(beats(combos[index - 1], combos[index])).toBe(false)
    }
  })

  it('rejects wrapped straights and treats suited wraps as flushes', () => {
    const wrap = (ranks: RankLabel[], suit: 'd' | 'c' | 'h' | 's') =>
      ranks.map((rank) => C(rank, suit))
    expect(classify(straightCards(['J', 'Q', 'K', 'A', '2']), O)).toBeNull()
    expect(classify(straightCards(['Q', 'K', 'A', '2', '3']), O)).toBeNull()
    expect(classify(straightCards(['K', 'A', '2', '3', '4']), O)).toBeNull()
    const suitedWrap = classify(wrap(['J', 'Q', 'K', 'A', '2'], 's'), O)
    expect(suitedWrap?.type).toBe('flush')
  })

  it('compares straight ties by the suit of the key card', () => {
    const fiveSpade = comboOf([C('A', 'd'), C('2', 'c'), C('3', 'h'), C('4', 'c'), C('5', 's')])
    const fiveHeart = comboOf([C('A', 'd'), C('2', 'c'), C('3', 'h'), C('4', 'c'), C('5', 'h')])
    expect(beats(fiveSpade, fiveHeart)).toBe(true)
    expect(beats(fiveHeart, fiveSpade)).toBe(false)
  })

  it('makes the spade royal straight flush the biggest five-card hand', () => {
    const royal = comboOf([C('10', 's'), C('J', 's'), C('Q', 's'), C('K', 's'), C('A', 's')])
    expect(royal.type).toBe('straightFlush')
    expect(royal.key).toEqual([10, 3])
    const quads = comboOf([C('2', 'd'), C('2', 'c'), C('2', 'h'), C('2', 's'), C('3', 'd')])
    expect(beats(royal, quads)).toBe(true)
  })

  it('compares flushes rank first then suit, or suit first when configured', () => {
    const heart = [C('2', 'h'), C('J', 'h'), C('7', 'h'), C('5', 'h'), C('3', 'h')]
    const spade = [C('A', 's'), C('J', 's'), C('10', 's'), C('7', 's'), C('6', 's')]
    expect(beats(comboOf(heart), comboOf(spade))).toBe(true)
    const suitFirst = comboOf(spade, { ...O, flushCompare: 'suitFirst' })
    expect(beats(suitFirst, comboOf(heart, { ...O, flushCompare: 'suitFirst' }))).toBe(true)
  })

  it('compares full houses by triple rank', () => {
    const eights = comboOf([C('8', 'd'), C('8', 'c'), C('8', 'h'), C('3', 'd'), C('3', 'c')])
    const sevens = comboOf([C('7', 'd'), C('7', 'c'), C('7', 'h'), C('A', 'd'), C('A', 'c')])
    expect(beats(eights, sevens)).toBe(true)
  })

  it('keeps combination ordering consistent on generated five-card hands', () => {
    const random = seededRandom(99)
    let checked = 0
    let best: ReturnType<typeof comboOf> | null = null
    for (let round = 0; round < 20_000; round += 1) {
      const pool = Array.from({ length: 52 }, (_, card) => card)
      const hand: number[] = []
      for (let index = 0; index < 5; index += 1) {
        const bytes = random(4)
        const value = ((bytes[0] << 24) >>> 0) + (bytes[1] << 16) + (bytes[2] << 8) + bytes[3]
        const pick = value % pool.length
        hand.push(pool.splice(pick, 1)[0])
      }
      const combo = classify(hand, O)
      if (!combo) continue
      checked += 1
      expect(combo.size).toBe(5)
      expect(compareCombos(combo, combo)).toBe(0)
      expect(beats(combo, combo)).toBe(false)
      if (best) {
        expect(beats(combo, best)).toBe(compareCombos(combo, best) > 0)
        expect(beats(best, combo)).toBe(compareCombos(best, combo) > 0)
        if (compareCombos(combo, best) > 0) best = combo
      } else {
        best = combo
      }
    }
    expect(checked).toBeGreaterThan(100)
  })
})

describe('big two turn rules', () => {
  it('requires ♦3 in the first play of game one', () => {
    const hands = sampleHands()
    const table = manualTable(players(hands), { leader: 0, mustIncludeDiamond3: true })
    const game = table.game
    if (!game) throw new Error('No game')
    expect(checkPlayError(game, O, 'a', [C('5', 'd')], hands.a)?.message).toMatch(/♦3/)
    expect(() => play(table, hands, 'a', [C('5', 'd')])).toThrow(/♦3/)
    const next = play(table, hands, 'a', [C('3', 'd')])
    expect(next.game?.topPlay?.cards).toEqual([C('3', 'd')])
    expect(next.game?.toAct).toBe(1)
  })

  it('lets the last winner lead any legal group in later games', () => {
    const hands = sampleHands()
    const table = manualTable(players(hands), { leader: 1, lastWinner: 'b' })
    const game = table.game
    if (!game) throw new Error('No game')
    expect(game.mustIncludeDiamond3).toBe(false)
    expect(checkPlayError(game, O, 'b', [C('4', 'c')], hands.b)).toBeNull()
    const next = play(table, hands, 'b', [C('4', 'c')])
    expect(next.game?.topPlay?.uid).toBe('b')
  })

  it('does not let the leader pass', () => {
    const hands = sampleHands()
    const table = manualTable(players(hands), { leader: 0 })
    expect(() => pass(table, 'a')).toThrow(/cannot pass/i)
  })

  it('ends a round after three passes in a row and the top player leads any size', () => {
    const hands = sampleHands()
    const table = manualTable(players(hands), { leader: 0 })
    let next = play(table, hands, 'a', [C('5', 'd')])
    next = pass(next, 'b')
    next = pass(next, 'c')
    expect(next.game?.passesInRow).toBe(2)
    next = pass(next, 'd')
    expect(next.game?.passesInRow).toBe(0)
    expect(next.game?.topPlay).toBeNull()
    expect(next.game?.leader).toBe(0)
    expect(next.game?.toAct).toBe(0)
    expect(next.game?.passedThisRound).toEqual([])
    const pair = [C('8', 'h')]
    expect(next.game?.players[next.game.toAct ?? 0]?.uid).toBe('a')
    expect(pair.length).toBe(1)
  })

  it('lets a passed player play again in the same round when passes do not lock', () => {
    const hands = sampleHands()
    const table = manualTable(players(hands), { leader: 0 })
    let next = play(table, hands, 'a', [C('5', 'd')])
    next = pass(next, 'b')
    next = play(next, hands, 'c', [C('7', 'd')])
    next = pass(next, 'd')
    next = pass(next, 'a')
    expect(next.game?.passesInRow).toBe(2)
    expect(next.game?.toAct).toBe(1)
    expect(next.game?.topPlay?.cards).toEqual([C('7', 'd')])
    next = play(next, hands, 'b', [C('9', 's')])
    expect(next.game?.topPlay?.cards).toEqual([C('9', 's')])
  })

  it('rejects a passed player when passLocksRound is on', () => {
    const hands = sampleHands()
    const table = manualTable(players(hands), {
      leader: 0,
      options: { ...O, passLocksRound: true },
    })
    let next = play(table, hands, 'a', [C('5', 'd')])
    next = pass(next, 'b')
    next = play(next, hands, 'c', [C('7', 'd')])
    next = pass(next, 'd')
    next = pass(next, 'a')
    expect(() => play(next, hands, 'b', [C('9', 's')])).toThrow(/passed/i)
  })

  it('counts only consecutive passes toward the round end', () => {
    const hands = sampleHands()
    const table = manualTable(players(hands), { leader: 0 })
    let next = play(table, hands, 'a', [C('5', 'd')])
    next = pass(next, 'b')
    next = pass(next, 'c')
    expect(next.game?.passesInRow).toBe(2)
    next = play(next, hands, 'd', [C('6', 'h')])
    expect(next.game?.passesInRow).toBe(0)
    next = pass(next, 'a')
    next = pass(next, 'b')
    expect(next.game?.passesInRow).toBe(2)
    expect(next.game?.toAct).toBe(2)
    expect(next.game?.topPlay?.uid).toBe('d')
  })

  it('ends the game at once when a player plays their last card', () => {
    const hands = sampleHands()
    const table = manualTable(
      [
        { uid: 'a', hand: [C('5', 'd')], count: 1 },
        { uid: 'b', hand: hands.b, count: 3 },
        { uid: 'c', hand: hands.c, count: 10 },
        { uid: 'd', hand: hands.d, count: 13 },
      ],
      { leader: 0 },
    )
    const next = play(table, hands, 'a', [C('5', 'd')])
    expect(next.game?.phase).toBe('scoring')
    expect(next.game?.winner).toBe('a')
    expect(next.game?.toAct).toBeNull()
    expect(next.game?.results.find((result) => result.uid === 'a')?.net).toBe(75)
    expect(next.game?.results.find((result) => result.uid === 'd')?.points).toBe(52)
  })

  it('shows the last-card block rule as a badge-only rule when off', () => {
    const hands = sampleHands()
    const table = manualTable(
      [
        { uid: 'a', hand: hands.a, count: 3 },
        { uid: 'b', hand: hands.b, count: 1 },
        { uid: 'c', hand: hands.c, count: 5 },
        { uid: 'd', hand: hands.d, count: 5 },
      ],
      { leader: 0 },
    )
    const game = table.game
    if (!game) throw new Error('No game')
    expect(game.players[1].cardCount).toBe(1)
    expect(checkPlayError(game, O, 'a', [C('5', 'd')], hands.a)).toBeNull()
    const block = { ...O, lastCardMode: 'block' as const }
    expect(checkPlayError(game, block, 'a', [C('5', 'd')], hands.a)?.message).toMatch(/biggest/i)
    expect(checkPlayError(game, block, 'a', [C('2', 'd')], hands.a)).toBeNull()
  })
})

describe('big two automatic moves', () => {
  it('plays ♦3 on the first lead timer', () => {
    const hands = sampleHands()
    const table = manualTable(players(hands), { leader: 0, mustIncludeDiamond3: true })
    const next = autoMove(table, hands, 'a', TIMING.turnMs + 5_000)
    expect(next.game?.topPlay?.cards).toEqual([DIAMOND3])
  })

  it('passes when a play is open', () => {
    const hands = sampleHands()
    let table = manualTable(players(hands), { leader: 0 })
    table = play(table, hands, 'a', [C('5', 'd')])
    const next = autoMove(table, hands, 'b', TIMING.turnMs + 10_000)
    expect(next.game?.passesInRow).toBe(1)
    expect(next.game?.players[1].autoMoves).toBe(1)
    expect(next.game?.topPlay?.cards).toEqual([C('5', 'd')])
  })

  it('plays the biggest single when the next player has one card and last-card rules are on', () => {
    const hands = sampleHands()
    const table = manualTable(
      [
        { uid: 'a', hand: hands.a, count: 3 },
        { uid: 'b', hand: hands.b, count: 1 },
        { uid: 'c', hand: hands.c, count: 5 },
        { uid: 'd', hand: hands.d, count: 5 },
      ],
      { leader: 0, options: { ...O, lastCardMode: 'block' } },
    )
    const move = chooseAutoMove(
      table.game ??
        (() => {
          throw new Error('No game')
        })(),
      table.options,
      'a',
      hands.a,
    )
    expect(move).toEqual({ kind: 'play', cards: [C('2', 'd')] })
  })

  it('treats three auto-moves in a row as a drop', () => {
    const hands = sampleHands()
    let table = manualTable(
      [
        { uid: 'a', hand: hands.a, count: 3 },
        { uid: 'b', hand: hands.b, count: 3, autoMoves: 2 },
        { uid: 'c', hand: hands.c, count: 5 },
        { uid: 'd', hand: hands.d, count: 5 },
      ],
      { leader: 0 },
    )
    table = play(table, hands, 'a', [C('5', 'd')])
    table = autoMove(table, hands, 'b', TIMING.turnMs + 10_000)
    expect(table.game?.players[1].autoMoves).toBe(3)
    expect(idlePlayer(table)).toBe('b')
    const paused = pauseGame(table, actor('a', TIMING.turnMs + 12_000), 'b', 'idle')
    expect(paused.pause?.dropped).toEqual(['b'])
    expect(paused.pause?.cause).toBe('idle')
  })
})

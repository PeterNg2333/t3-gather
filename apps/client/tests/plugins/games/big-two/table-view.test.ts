import { describe, expect, it } from 'vitest'
import { DEFAULT_OPTIONS } from '@/plugins/games/big-two/model/constants.ts'
import { legalPlays } from '@/plugins/games/big-two/model/rules.helper.ts'
import type { TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import { comboPreview } from '@/plugins/games/big-two/view/combo-preview.helper.ts'
import { hintFor } from '@/plugins/games/big-two/view/hand.helper.ts'
import { roundTrail } from '@/plugins/games/big-two/view/round-trail.helper.ts'
import { seatPosition } from '@/plugins/games/big-two/view/seat-layout.helper.ts'
import { C, manualTable, pass, play } from './big-two.fixture.ts'

const options = { ...DEFAULT_OPTIONS }

const fourPlayers = () => {
  const hands: Record<string, number[]> = {
    a: [C('4', 'c'), C('6', 'c'), C('9', 'c'), C('K', 'c')],
    b: [C('5', 'c'), C('7', 'c'), C('10', 'c'), C('A', 'c')],
    c: [C('5', 'h'), C('8', 'h'), C('J', 'h'), C('A', 'h')],
    d: [C('5', 's'), C('8', 's'), C('Q', 's'), C('A', 's')],
  }
  const table = manualTable(Object.entries(hands).map(([uid, hand]) => ({ uid, hand: [...hand] })))
  return { table, hands }
}

const gameOf = (table: TableState) => table.game

describe('seatPosition', () => {
  it('puts my seat at the bottom and the next seat on the right', () => {
    expect([0, 1, 2, 3].map((seat) => seatPosition(seat, 2))).toEqual([
      'top',
      'left',
      'bottom',
      'right',
    ])
  })

  it('uses seat 0 as the bottom for a spectator', () => {
    expect([0, 1, 2, 3].map((seat) => seatPosition(seat, -1))).toEqual([
      'bottom',
      'right',
      'top',
      'left',
    ])
  })
})

describe('roundTrail', () => {
  it('shows the latest play or pass of each player in the round', () => {
    const { hands } = fourPlayers()
    let table = fourPlayers().table
    table = play(table, hands, 'a', [C('4', 'c')])
    table = pass(table, 'b')
    table = play(table, hands, 'c', [C('5', 'h')])
    const trail = roundTrail(gameOf(table))
    expect(trail.get('a')).toEqual({ kind: 'play', cards: [C('4', 'c')] })
    expect(trail.get('b')).toEqual({ kind: 'pass' })
    expect(trail.get('c')).toEqual({ kind: 'play', cards: [C('5', 'h')] })
    expect(trail.has('d')).toBe(false)
  })

  it('keeps a pass, then shows a later play by the same player', () => {
    const { hands } = fourPlayers()
    let table = fourPlayers().table
    table = play(table, hands, 'a', [C('4', 'c')])
    table = pass(table, 'b')
    table = play(table, hands, 'c', [C('5', 'h')])
    table = pass(table, 'd')
    table = play(table, hands, 'a', [C('6', 'c')])
    table = play(table, hands, 'b', [C('7', 'c')])
    const trail = roundTrail(gameOf(table))
    expect(trail.get('a')).toEqual({ kind: 'play', cards: [C('6', 'c')] })
    expect(trail.get('b')).toEqual({ kind: 'play', cards: [C('7', 'c')] })
    expect(trail.get('d')).toEqual({ kind: 'pass' })
  })

  it('clears after three passes in a row and starts a new round', () => {
    const { hands } = fourPlayers()
    let table = fourPlayers().table
    table = play(table, hands, 'a', [C('4', 'c')])
    table = pass(table, 'b')
    table = pass(table, 'c')
    table = pass(table, 'd')
    expect(roundTrail(gameOf(table)).size).toBe(0)
    table = play(table, hands, 'a', [C('6', 'c')])
    const trail = roundTrail(gameOf(table))
    expect([...trail.keys()]).toEqual(['a'])
  })

  it('is empty without a game in play', () => {
    expect(roundTrail(null).size).toBe(0)
    expect(roundTrail(gameOf(fourPlayers().table)).size).toBe(0)
  })
})

describe('comboPreview', () => {
  it('returns nothing for an empty selection', () => {
    expect(comboPreview({ chosen: [], options, turn: true, error: null })).toBeNull()
  })

  it('names a legal combo and marks it ready on my turn', () => {
    const fullHouse = [C('10', 'd'), C('10', 'c'), C('10', 'h'), C('6', 'h'), C('6', 's')]
    expect(comboPreview({ chosen: fullHouse, options, turn: true, error: null })).toEqual({
      label: '俘虜',
      tone: 'ready',
    })
  })

  it('marks a combo that cannot be played now as blocked', () => {
    const preview = comboPreview({
      chosen: [C('3', 'd')],
      options,
      turn: true,
      error: new Error('That play does not beat the top play.'),
    })
    expect(preview?.tone).toBe('blocked')
  })

  it('marks cards that do not form a combo as invalid', () => {
    expect(
      comboPreview({ chosen: [C('3', 'd'), C('4', 'c')], options, turn: true, error: null }),
    ).toEqual({ label: '唔係牌型', tone: 'invalid' })
  })

  it('shows the combo name as idle when it is not my turn', () => {
    expect(
      comboPreview({ chosen: [C('3', 'd'), C('3', 'c')], options, turn: false, error: null }),
    ).toEqual({ label: '一對', tone: 'idle' })
  })
})

describe('hintFor', () => {
  it('cycles through the legal plays and wraps around', () => {
    const hand = [C('3', 'd'), C('3', 'c'), C('5', 'h')]
    const table = manualTable([
      { uid: 'a', hand },
      { uid: 'b', hand: [C('9', 'c')] },
      { uid: 'c', hand: [C('9', 'h')] },
      { uid: 'd', hand: [C('9', 's')] },
    ])
    const game = gameOf(table)
    if (!game) throw new Error('No game')
    const plays = legalPlays(game, options, 'a', hand)
    expect(plays.length).toBeGreaterThan(1)
    const picks = [0, 1, plays.length].map((attempt) => [
      ...hintFor(game, options, 'a', hand, attempt).selected,
    ])
    expect(picks[0]).toEqual(plays[0])
    expect(picks[1]).toEqual(plays[1])
    expect(picks[2]).toEqual(plays[0])
  })

  it('tells the player to pass when nothing beats the top play', () => {
    const { hands } = fourPlayers()
    let table = fourPlayers().table
    table = play(table, hands, 'a', [C('K', 'c')])
    table = play(table, hands, 'b', [C('A', 'c')])
    const game = gameOf(table)
    if (!game) throw new Error('No game')
    const result = hintFor(game, options, 'c', [C('5', 'h'), C('8', 'h')], 3)
    expect(result.selected.size).toBe(0)
    expect(result.note).toBe('冇牌出得，Pass 啦。')
  })
})

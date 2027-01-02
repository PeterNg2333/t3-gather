import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import { LastCardPop } from '@/plugins/games/big-two/view/LastCardPop.tsx'
import { lastCardCall } from '@/plugins/games/big-two/view/last-card.helper.ts'
import { C, manualTable, pass, play } from './big-two.fixture.ts'

const STRAIGHT = [C('3', 'c'), C('4', 'h'), C('5', 'c'), C('6', 'c'), C('7', 'h')]

const start = (hands: Record<string, number[]>) =>
  manualTable(Object.entries(hands).map(([uid, hand]) => ({ uid, hand: [...hand] })))

const nearlyDone = () => {
  const hands: Record<string, number[]> = {
    a: [C('4', 'c'), C('K', 'c')],
    b: [C('5', 'c'), C('A', 'c')],
    c: [C('6', 'h'), C('8', 'h'), C('J', 'h')],
  }
  return { hands, table: start(hands) }
}

const pop = (table: TableState, uid = 'c') =>
  renderToStaticMarkup(createElement(LastCardPop, { table, uid }))

describe('lastCardCall', () => {
  it('is empty without a game and before any player is down to one card', () => {
    const { hands, table } = nearlyDone()
    expect(lastCardCall(null)).toBeNull()
    expect(lastCardCall(table.game)).toBeNull()
    hands.a = [C('4', 'c'), C('9', 'c'), C('K', 'c')]
    const twoLeft = play(start(hands), hands, 'a', [C('4', 'c')])
    expect(twoLeft.game?.players[0].cardCount).toBe(2)
    expect(lastCardCall(twoLeft.game)).toBeNull()
  })

  it('calls the player whose play leaves one card', () => {
    const { hands, table } = nearlyDone()
    const next = play(table, hands, 'a', [C('4', 'c')])
    expect(lastCardCall(next.game)).toEqual({ key: '1:a', uid: 'a', afterBanner: false })
  })

  it('keeps the same key while other players act, so the pop does not repeat', () => {
    const { hands } = nearlyDone()
    hands.b = [C('5', 'c'), C('9', 'c'), C('A', 'c')]
    let table = play(start(hands), hands, 'a', [C('4', 'c')])
    const key = lastCardCall(table.game)?.key
    table = play(table, hands, 'b', [C('5', 'c')])
    expect(lastCardCall(table.game)?.key).toBe(key)
    table = pass(table, 'c')
    expect(lastCardCall(table.game)?.key).toBe(key)
    table = pass(table, 'a')
    expect(table.game?.topPlay).toBeNull()
    expect(lastCardCall(table.game)?.key).toBe(key)
  })

  it('moves to the newest player when a second player reaches one card', () => {
    const { hands, table } = nearlyDone()
    const first = play(table, hands, 'a', [C('4', 'c')])
    const second = play(first, hands, 'b', [C('5', 'c')])
    expect(lastCardCall(second.game)?.key).toBe('1:b')
    expect(lastCardCall(pass(second, 'c').game)?.key).toBe('1:b')
  })

  it('uses a new key for the same player in the next game', () => {
    const { hands, table } = nearlyDone()
    const next = play(table, hands, 'a', [C('4', 'c')])
    const later = next.game && { ...next.game, no: 2 }
    expect(lastCardCall(later)?.key).toBe('2:a')
  })

  it('waits for the five-card banner when that play leaves one card', () => {
    const hands = { a: [...STRAIGHT, C('K', 'c')], b: [C('9', 'c'), C('A', 'c')] }
    const next = play(start(hands), hands, 'a', STRAIGHT)
    expect(lastCardCall(next.game)).toEqual({ key: '1:a', uid: 'a', afterBanner: true })
  })

  it('stops when the last card is played and the game goes to scoring', () => {
    const { hands, table } = nearlyDone()
    let next = play(table, hands, 'a', [C('4', 'c')])
    next = pass(next, 'b')
    next = pass(next, 'c')
    next = play(next, hands, 'a', [C('K', 'c')])
    expect(next.game?.phase).toBe('scoring')
    expect(lastCardCall(next.game)).toBeNull()
  })
})

describe('LastCardPop', () => {
  it('keeps an empty status area until a player is down to one card', () => {
    const markup = pop(nearlyDone().table)
    expect(markup).toContain('role="status"')
    expect(markup).not.toContain('Last Card')
  })

  it('names the player for everyone else and says 你 to that player', () => {
    const { hands, table } = nearlyDone()
    const next = play(table, hands, 'a', [C('4', 'c')])
    expect(pop(next, 'c')).toContain('>A</span>')
    expect(pop(next, 'c')).toContain('Last Card!')
    expect(pop(next, 'spectator')).toContain('>A</span>')
    expect(pop(next, 'a')).toContain('>你</span>')
  })

  it('never shows the face of the last card', () => {
    const { hands, table } = nearlyDone()
    const markup = pop(play(table, hands, 'a', [C('4', 'c')]))
    expect(markup).toContain('big-two-card-back')
    expect(markup).not.toContain('big-two-card-rank')
  })

  it('stays hidden while the five-card banner shows', () => {
    const hands = { a: [...STRAIGHT, C('K', 'c')], b: [C('9', 'c'), C('A', 'c')] }
    expect(pop(play(start(hands), hands, 'a', STRAIGHT))).not.toContain('Last Card')
  })
})

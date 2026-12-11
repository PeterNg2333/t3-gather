import { describe, expect, it } from 'vitest'
import { act } from '@/plugins/games/texas-holdem/model/bet.reducer.ts'
import type { BetAction } from '@/plugins/games/texas-holdem/model/betting.helper.ts'
import { HISTORY_LIMITS } from '@/plugins/games/texas-holdem/model/constants.ts'
import { unlockKey } from '@/plugins/games/texas-holdem/model/deck-lock.helper.ts'
import { historyOf } from '@/plugins/games/texas-holdem/model/hand-log.helper.ts'
import { readTable, type TableState } from '@/plugins/games/texas-holdem/model/table.dto.ts'
import { leaveTable, openTable } from '@/plugins/games/texas-holdem/model/table.reducer.ts'
import { createCardMemo } from '@/plugins/games/texas-holdem/session/card-memo.helper.ts'
import type { StorageLike } from '@/plugins/games/texas-holdem/session/key-store.helper.ts'
import { actionColumns } from '@/plugins/games/texas-holdem/view/action-lines.helper.ts'
import { KeyRing, actor, dealHand, runCrypto, seatedTable, seededRandom } from './holdem.fixture.ts'

const random = seededRandom(41)

const play = (start: TableState, ring: KeyRing, uid: string, action: BetAction) => {
  const hand = start.hand
  if (!hand || hand.toAct === null) throw new Error('Nobody to act')
  expect(hand.players[hand.toAct].uid).toBe(uid)
  const next = act(start, action, actor(uid, 3_000), unlockKey(ring.key(uid, hand.no)))
  return runCrypto(next, ring, random, 3_000)
}

const memoryStorage = (): StorageLike => {
  const values = new Map<string, string>()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
    key: (index) => [...values.keys()][index] ?? null,
    get length() {
      return values.size
    },
  }
}

describe('texas holdem action lines and hand history', () => {
  it('records blinds, every action and the running pot', () => {
    const ring = new KeyRing(random)
    let table = dealHand(seatedTable({ a: 500, b: 500, c: 500 }), ring, random)
    expect(table.hand?.actions?.map(({ uid, kind, to, pot }) => [uid, kind, to, pot])).toEqual([
      ['b', 'sb', 5, 5],
      ['c', 'bb', 10, 15],
    ])
    table = play(table, ring, 'a', { kind: 'raise', to: 30 })
    table = play(table, ring, 'b', { kind: 'fold' })
    table = play(table, ring, 'c', { kind: 'call' })
    expect(table.hand?.street).toBe('flop')
    table = play(table, ring, 'c', { kind: 'check' })
    table = play(table, ring, 'a', { kind: 'raise', to: 40 })
    table = play(table, ring, 'c', { kind: 'fold' })
    const lines = table.hand?.actions?.slice(2).map(({ street, uid, kind, to, pot }) => {
      return `${street}:${uid}:${kind}:${to}:${pot}`
    })
    expect(lines).toEqual([
      'preflop:a:raise:30:45',
      'preflop:b:fold:5:45',
      'preflop:c:call:30:65',
      'flop:c:check:0:65',
      'flop:a:bet:40:105',
      'flop:c:fold:0:105',
    ])
    expect(table.hand?.phase).toBe('done')
  })

  it('archives finished hands with public cards only and clears them when the table closes', () => {
    const ring = new KeyRing(random)
    let table = dealHand(seatedTable({ a: 500, b: 500 }), ring, random)
    table = play(table, ring, 'a', { kind: 'fold' })
    const [record] = historyOf(table)
    expect(record).toMatchObject({ no: 1, pot: 15, board: [] })
    expect(record.players.map(({ name, hole, won, label }) => [name, hole, won, label])).toEqual([
      ['A', null, 0, 'Folded'],
      ['B', null, 15, 'Won uncontested'],
    ])
    expect(record.summary).toMatch(/B wins 15/)
    expect(readTable(JSON.parse(JSON.stringify(table)))?.history).toHaveLength(1)

    let open = leaveTable(table, actor('a')).table
    expect(historyOf(open)).toHaveLength(1)
    open = leaveTable(open, actor('b')).table
    expect(open.hostUid).toBeNull()
    expect(historyOf(open)).toEqual([])
    expect(open.log).toEqual([])
    const reopened = openTable(open, { name: 'Again', blinds: { small: 1, big: 2 } }, actor('c', 9))
    expect(reopened).toMatchObject({ history: [], openedAt: 9, handNo: 1 })
  })

  it('keeps only the most recent hands', () => {
    const table = seatedTable({ a: 500, b: 500 })
    const filler = { no: 0, endedAt: 0, pot: 0, board: [], players: [], actions: [], summary: '' }
    const full = Array.from({ length: HISTORY_LIMITS.hands }, (_, no) => ({ ...filler, no }))
    const ring = new KeyRing(random)
    let next = dealHand({ ...table, history: full, handNo: 50 }, ring, random)
    next = play(next, ring, 'a', { kind: 'fold' })
    const history = historyOf(next)
    expect(history).toHaveLength(HISTORY_LIMITS.hands)
    expect(history[0].no).toBe(1)
    expect(history.at(-1)?.no).toBe(51)
  })

  it('still reads tables saved before history existed', () => {
    const table = seatedTable({ a: 500, b: 500 })
    const legacy: Record<string, unknown> = { ...table }
    delete legacy.history
    delete legacy.openedAt
    expect(historyOf(readTable(legacy))).toEqual([])
  })

  it('groups action lines into blinds and streets with the pot after each', () => {
    const columns = actionColumns(
      [
        { street: 'preflop', uid: 'b', kind: 'sb', to: 5, pot: 5 },
        { street: 'preflop', uid: 'c', kind: 'bb', to: 10, pot: 15 },
        { street: 'preflop', uid: 'a', kind: 'allin', to: 300, pot: 315 },
        { street: 'preflop', uid: 'c', kind: 'call', to: 300, pot: 605 },
      ],
      (uid) => uid.toUpperCase(),
      5,
    )
    expect(columns.map(({ label, pot }) => `${label}:${pot}`)).toEqual([
      'Blinds:15',
      'Pre-flop:605',
      'Flop:605',
      'Turn:605',
      'River:605',
    ])
    expect(columns[1].lines.map(({ name, text }) => `${name} ${text}`)).toEqual([
      'A All in 300',
      'C Call 290',
    ])
    const folded = actionColumns(
      [{ street: 'preflop', uid: 'a', kind: 'fold', to: 0, pot: 15 }],
      String,
      0,
    )
    expect(folded.map(({ pot }) => pot)).toEqual([null, 15, null, null, null])
  })

  it('remembers my own cards per table and forgets them when the table reopens', () => {
    const storage = memoryStorage()
    const memo = createCardMemo(storage)
    expect(memo.remember('table-1', 100, 1, [3, 4])).toEqual({ 1: [3, 4] })
    memo.remember('table-1', 100, 2, [5, 6])
    expect(createCardMemo(storage).read('table-1', 100)).toEqual({ 1: [3, 4], 2: [5, 6] })
    expect(createCardMemo(storage).read('table-1', 200)).toEqual({})
    const fresh = createCardMemo(storage)
    expect(fresh.remember('table-1', 200, 7, [8, 9])).toEqual({ 7: [8, 9] })
    expect(createCardMemo(storage).read('table-1', 100)).toEqual({})
    expect(createCardMemo(null).read('table-1', 100)).toEqual({})
  })
})

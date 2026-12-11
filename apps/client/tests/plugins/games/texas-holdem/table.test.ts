import { describe, expect, it } from 'vitest'
import { act } from '@/plugins/games/texas-holdem/model/bet.reducer.ts'
import { TIMING } from '@/plugins/games/texas-holdem/model/constants.ts'
import { readHole } from '@/plugins/games/texas-holdem/model/crypto.reducer.ts'
import { PLAIN_DECK, unlockKey } from '@/plugins/games/texas-holdem/model/deck-lock.helper.ts'
import { readTable, type TableState } from '@/plugins/games/texas-holdem/model/table.dto.ts'
import {
  leaveTable,
  openTable,
  setSittingOut,
  sitDown,
  startHand,
  timeoutHand,
} from '@/plugins/games/texas-holdem/model/table.reducer.ts'
import {
  KeyRing,
  REAL_CRYPTO_BUDGET,
  actor,
  dealHand,
  runCrypto,
  seatedTable,
  seededRandom,
  totalChips,
} from './holdem.fixture.ts'

const toActUid = (table: TableState) => {
  const hand = table.hand
  if (!hand || hand.toAct === null) throw new Error('Nobody to act')
  return hand.players[hand.toAct].uid
}

const checkDown = (start: TableState, ring: KeyRing, random: ReturnType<typeof seededRandom>) => {
  let table = start
  for (let guard = 0; guard < 60 && table.hand?.phase !== 'done'; guard += 1) {
    if (table.hand?.phase === 'betting') {
      const uid = toActUid(table)
      const hand = table.hand
      const player = hand.players[hand.toAct ?? 0]
      const kind = player.bet === hand.currentBet ? 'check' : 'call'
      table = act(table, { kind }, actor(uid, 3_000), unlockKey(ring.key(uid, hand.no)))
    }
    table = runCrypto(table, ring, random, 3_000)
  }
  return table
}

describe('texas holdem table setup', () => {
  it('opens a table, validates blinds and buy-ins, and caps seats at eight', () => {
    expect(() => openTable(null, { name: 'x', blinds: { small: 0, big: 2 } }, actor('a'))).toThrow()
    expect(() => openTable(null, { name: 'x', blinds: { small: 5, big: 4 } }, actor('a'))).toThrow()
    let table = openTable(
      null,
      { name: '  Friday   night ', blinds: { small: 5, big: 10 } },
      actor('a'),
    )
    expect(table.name).toBe('Friday night')
    expect(() => sitDown(table, { seat: 0, buyIn: 199 }, actor('a'))).toThrow(/200 to 1000/)
    expect(() => sitDown(table, { seat: 0, buyIn: 1001 }, actor('a'))).toThrow()
    expect(() => sitDown(table, { seat: 0, buyIn: -5 }, actor('a'))).toThrow()
    for (let seat = 0; seat < 8; seat += 1) {
      table = sitDown(table, { seat, buyIn: 200 }, actor(`p${seat}`))
    }
    expect(() => sitDown(table, { seat: 8, buyIn: 200 }, actor('late'))).toThrow()
    expect(() => sitDown(table, { seat: 0, buyIn: 200 }, actor('late'))).toThrow(/taken/)
    expect(() => sitDown(table, { seat: 1, buyIn: 200 }, actor('p0'))).toThrow(/already/)
    expect(() =>
      openTable(table, { name: 'x', blinds: { small: 1, big: 2 } }, actor('z')),
    ).toThrow()
  })

  it('cashes out on leave, passes the host, and frees an empty table', () => {
    const table = seatedTable({ a: 500, b: 700 })
    const first = leaveTable(table, actor('a'))
    expect(first.cashOut).toBe(500)
    expect(first.table.hostUid).toBe('b')
    const second = leaveTable(first.table, actor('b'))
    expect(second.cashOut).toBe(700)
    expect(second.table.hostUid).toBeNull()
    expect(second.table.seats.every((seat) => seat === null)).toBe(true)
    expect(() => leaveTable(second.table, actor('b'))).toThrow()
  })

  it('reads empty, valid, newer, and damaged table documents safely', () => {
    expect(readTable(null)).toBeNull()
    const table = seatedTable({ a: 500, b: 500 })
    expect(readTable(JSON.parse(JSON.stringify(table)))).toEqual(table)
    expect(() => readTable({ version: 2 })).toThrow(/newer/)
    expect(() => readTable({ version: 1, seats: 'broken' })).toThrow(/could not be read/)
  })
})

describe('texas holdem hands', REAL_CRYPTO_BUDGET, () => {
  it('posts heads-up blinds with the dealer on the small blind and acting first', () => {
    const table = startHand(seatedTable({ a: 500, b: 500 }), actor('a'), true)
    const hand = table.hand
    expect(hand?.players.map((player) => player.bet)).toEqual([5, 10])
    expect(totalChips(table)).toBe(1000)
    const ring = new KeyRing(seededRandom(1))
    const dealt = runCrypto(table, ring, seededRandom(2))
    expect(dealt.hand?.phase).toBe('betting')
    expect(dealt.hand?.toAct).toBe(0)
  })

  it('keeps hole cards secret: only the owner can read them', () => {
    const ring = new KeyRing(seededRandom(3))
    const table = dealHand(seatedTable({ a: 500, b: 500, c: 500 }), ring, seededRandom(4))
    const hand = table.hand
    if (!hand) throw new Error('No hand')
    const stored = JSON.stringify(table)
    for (const cipher of PLAIN_DECK) expect(stored).not.toContain(`"c":"${cipher}"`)
    const mine = readHole(hand, 'a', ring.key('a', hand.no))
    expect(mine).toHaveLength(2)
    expect(readHole(hand, 'a', ring.key('b', hand.no))).toBeNull()
    expect(hand.players.every((player) => player.hole === null)).toBe(true)
  })

  it('plays to showdown, reveals the board, and conserves chips', () => {
    const ring = new KeyRing(seededRandom(5))
    const random = seededRandom(6)
    const table = checkDown(
      dealHand(seatedTable({ a: 500, b: 500, c: 500 }), ring, random),
      ring,
      random,
    )
    expect(table.hand?.phase).toBe('done')
    expect(table.hand?.board).toHaveLength(5)
    expect(table.hand?.players.every((player) => player.hole?.length === 2)).toBe(true)
    expect(totalChips(table)).toBe(1500)
    expect(table.hand?.results.reduce((total, result) => total + result.won, 0)).toBe(30)
  })

  it('ends the hand when everyone else folds, without showing cards', () => {
    const ring = new KeyRing(seededRandom(7))
    const random = seededRandom(8)
    let table = dealHand(seatedTable({ a: 500, b: 500, c: 500 }), ring, random)
    for (let fold = 0; fold < 2; fold += 1) {
      const uid = toActUid(table)
      table = act(table, { kind: 'fold' }, actor(uid), unlockKey(ring.key(uid, 1)))
    }
    expect(table.hand?.phase).toBe('done')
    expect(table.hand?.players.every((player) => player.hole === null)).toBe(true)
    expect(totalChips(table)).toBe(1500)
    expect(table.hand?.results.find((result) => result.won > 0)?.label).toBe('Won uncontested')
  })

  it('enforces turn order and minimum raises', () => {
    const ring = new KeyRing(seededRandom(9))
    let table = dealHand(seatedTable({ a: 500, b: 500, c: 500 }), ring, seededRandom(10))
    const uid = toActUid(table)
    const other = table.hand?.players.find((player) => player.uid !== uid)?.uid ?? ''
    expect(() => act(table, { kind: 'call' }, actor(other), null)).toThrow()
    expect(() => act(table, { kind: 'check' }, actor(uid), null)).toThrow(/cannot check/)
    expect(() => act(table, { kind: 'raise', to: 15 }, actor(uid), null)).toThrow(/between 20/)
    expect(() => act(table, { kind: 'raise', to: 501 }, actor(uid), null)).toThrow()
    table = act(table, { kind: 'raise', to: 30 }, actor(uid), null)
    expect(table.hand?.currentBet).toBe(30)
    expect(table.hand?.minRaise).toBe(20)
  })

  it('runs out the board when players are all in', () => {
    const ring = new KeyRing(seededRandom(11))
    const random = seededRandom(12)
    let table = dealHand(seatedTable({ a: 300, b: 800 }), ring, random)
    table = act(table, { kind: 'allin' }, actor(toActUid(table)), null)
    table = act(table, { kind: 'call' }, actor(toActUid(table)), null)
    table = runCrypto(table, ring, random)
    expect(table.hand?.phase).toBe('done')
    expect(table.hand?.board).toHaveLength(5)
    expect(totalChips(table)).toBe(1100)
  })

  it('cancels a stalled hand after the deadline, refunds bets, and sits the staller out', () => {
    let table = startHand(seatedTable({ a: 500, b: 500 }), actor('a'), true)
    expect(() => timeoutHand(table, actor('b', 1_000))).toThrow()
    table = timeoutHand(table, actor('b', 1_000 + TIMING.cryptoMs))
    expect(table.hand?.phase).toBe('done')
    expect(table.hand?.summary).toMatch(/cancelled/)
    expect(table.seats[0]?.stack).toBe(500)
    expect(table.seats[1]?.stack).toBe(500)
    expect(table.seats[0]?.sittingOut).toBe(true)
  })

  it('skips players who sit out or have no chips, and needs two players', () => {
    let table = seatedTable({ a: 500, b: 0, c: 500 })
    table = setSittingOut(table, true, actor('c'))
    expect(() => startHand(table, actor('a'), true)).toThrow()
    table = setSittingOut(table, false, actor('c'))
    const started = startHand(table, actor('a'), true)
    expect(started.hand?.players.map((player) => player.uid)).toEqual(['a', 'c'])
    expect(() => leaveTable(started, actor('a'))).toThrow(/finish/)
    expect(leaveTable(started, actor('b')).cashOut).toBe(0)
  })

  it('waits before auto-dealing the next hand and rotates the dealer', () => {
    const ring = new KeyRing(seededRandom(13))
    let table = dealHand(seatedTable({ a: 500, b: 500, c: 500 }), ring, seededRandom(14))
    const uid = toActUid(table)
    table = act(table, { kind: 'fold' }, actor(uid), unlockKey(ring.key(uid, 1)))
    table = act(table, { kind: 'fold' }, actor(toActUid(table)), null)
    expect(table.hand?.phase).toBe('done')
    expect(() => startHand(table, actor('b', 1_000), false)).toThrow()
    const next = startHand(table, actor('b', 1_000 + TIMING.nextHandMs), false)
    expect(next.hand?.no).toBe(2)
    expect(next.dealerSeat).toBe(1)
  })
})

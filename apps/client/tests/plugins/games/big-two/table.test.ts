import { describe, expect, it } from 'vitest'
import { DEFAULT_OPTIONS, MAX_SEATS } from '@/plugins/games/big-two/model/constants.ts'
import { pauseGame } from '@/plugins/games/big-two/model/pause.reducer.ts'
import {
  collectUnclaimed,
  endRoom,
  isActive,
  leaveTable,
  openTable,
  seatedCount,
  sitDown,
  startIssue,
  tableReserves,
  topUp,
} from '@/plugins/games/big-two/model/table.reducer.ts'
import type { TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import { actor, manualTable } from './big-two.fixture.ts'

const open = (pointValue = 10, uid = 'a', now = 1_000) =>
  openTable(null, { name: ' Lunch ', pointValue }, actor(uid, now))

describe('big two room rules', () => {
  it('validates the point value on open and locks v1 options', () => {
    for (const value of [0, 1_001, 10.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => open(value)).toThrow(/point value/i)
    }
    expect(open(1).pointValue).toBe(1)
    expect(open(1_000).pointValue).toBe(1_000)
    const table = open(10)
    expect(table.name).toBe('Lunch')
    expect(table.options).toEqual(DEFAULT_OPTIONS)
    expect(table.hostUid).toBe('a')
    expect(() => openTable(table, { name: 'Two', pointValue: 10 }, actor('b'))).toThrow(
      /opened this table first/i,
    )
  })

  it('rejects buy-ins below 1x or above 10x cover coins and accepts both exact bounds', () => {
    const room = open(10)
    const min = 520
    const max = 5_200
    expect(() => sitDown(room, { seat: 1, buyIn: min - 1 }, actor('b'))).toThrow(/Buy in/)
    expect(() => sitDown(room, { seat: 1, buyIn: max + 1 }, actor('b'))).toThrow(/Buy in/)
    expect(() => sitDown(room, { seat: 1, buyIn: min + 0.5 }, actor('b'))).toThrow(/Buy in/)
    const low = sitDown(room, { seat: 1, buyIn: min }, actor('b'))
    expect(low.seats[1]?.stack).toBe(min)
    const high = sitDown(room, { seat: 2, buyIn: max }, actor('c'))
    expect(high.seats[2]?.stack).toBe(max)
  })

  it('rejects double seats and taken seats', () => {
    let table = sitDown(open(10), { seat: 0, buyIn: 520 }, actor('a'))
    expect(() => sitDown(table, { seat: 1, buyIn: 520 }, actor('a'))).toThrow(/already have a seat/)
    table = sitDown(table, { seat: 1, buyIn: 520 }, actor('b'))
    expect(() => sitDown(table, { seat: 1, buyIn: 520 }, actor('c'))).toThrow(/taken/)
    expect(() => sitDown(table, { seat: 9, buyIn: 520 }, actor('c'))).toThrow(/taken/)
    expect(seatedCount(table)).toBe(2)
  })

  it('keeps seats, stacks, and unclaimed reserves consistent through top-up and leave', () => {
    let table = sitDown(open(10), { seat: 0, buyIn: 520 }, actor('a'))
    table = sitDown(table, { seat: 1, buyIn: 520 }, actor('b'))
    expect(tableReserves(table)).toBe(1_040)
    table = topUp(table, { amount: 480 }, actor('a'))
    expect(table.seats[0]?.stack).toBe(1_000)
    expect(tableReserves(table)).toBe(1_520)
    expect(() => topUp(table, { amount: 0 }, actor('a'))).toThrow(/positive/)
    expect(() => topUp(table, { amount: 5_201 }, actor('a'))).toThrow(/cannot be more/)
    expect(() => topUp(table, { amount: 100 }, actor('c'))).toThrow(/do not have a seat/)
    const left = leaveTable(table, actor('a'))
    expect(left.cashOut).toBe(1_000)
    expect(left.table.seats[0]).toBeNull()
    expect(left.table.hostUid).toBe('b')
    expect(tableReserves(left.table)).toBe(520)
    const empty = leaveTable(left.table, actor('b'))
    expect(empty.cashOut).toBe(520)
    expect(empty.table.hostUid).toBeNull()
    expect(empty.table.seats.every((seat) => seat === null)).toBe(true)
    expect(tableReserves(empty.table)).toBe(0)
  })

  it('blocks top-up, leave, and end room while a game is open or paused', () => {
    const hands = {
      a: [0, 1, 2, 3, 4],
      b: [5, 6, 7, 8, 9],
      c: [10, 11, 12, 13, 14],
      d: [15, 16, 17, 18, 19],
    }
    const players = Object.entries(hands).map(([uid, hand]) => ({ uid, hand, count: 5 }))
    const playing = manualTable(players, { leader: 0 })
    expect(() => topUp(playing, { amount: 10 }, actor('a'))).toThrow(/finish/)
    expect(() => leaveTable(playing, actor('a'))).toThrow(/finish/)
    expect(() => endRoom(playing, actor('a'))).toThrow(/finish/)
    const paused = pauseGame(playing, actor('a', 2_000), 'b', 'presence')
    expect(paused.pause?.dropped).toEqual(['b'])
    expect(() => topUp(paused, { amount: 10 }, actor('a'))).toThrow(/finish/)
    expect(() => leaveTable(paused, actor('a'))).toThrow(/finish/)
    expect(() => endRoom(paused, actor('a'))).toThrow(/finish/)
    expect(() => sitDown(paused, { seat: 2, buyIn: 520 }, actor('x'))).toThrow(/paused/)
  })

  it('only lets the host end the room and moves every stack to unclaimed', () => {
    let table = sitDown(open(10), { seat: 0, buyIn: 520 }, actor('a'))
    table = sitDown(table, { seat: 1, buyIn: 800 }, actor('b'))
    expect(() => endRoom(table, actor('b'))).toThrow(/host/)
    const ended = endRoom(table, actor('a'))
    expect(isActive(ended)).toBe(false)
    expect(ended.seats.every((seat) => seat === null)).toBe(true)
    expect(ended.unclaimed).toEqual([
      { uid: 'a', name: 'A', amount: 520 },
      { uid: 'b', name: 'B', amount: 800 },
    ])
    expect(tableReserves(ended)).toBe(1_320)
  })

  it('lets each player collect only their own unclaimed coins once', () => {
    let table = sitDown(open(10), { seat: 0, buyIn: 520 }, actor('a'))
    table = sitDown(table, { seat: 1, buyIn: 800 }, actor('b'))
    const ended = endRoom(table, actor('a'))
    const first = collectUnclaimed(ended, actor('a'))
    expect(first.amount).toBe(520)
    expect(first.table.unclaimed).toEqual([{ uid: 'b', name: 'B', amount: 800 }])
    expect(() => collectUnclaimed(first.table, actor('a'))).toThrow(/no coins to collect/)
    const second = collectUnclaimed(first.table, actor('b'))
    expect(second.amount).toBe(800)
    expect(second.table.unclaimed).toEqual([])
    expect(tableReserves(second.table)).toBe(0)
  })

  it('keeps old unclaimed coins when a new room opens in an ended slot', () => {
    let table = sitDown(open(10), { seat: 0, buyIn: 520 }, actor('a'))
    table = sitDown(table, { seat: 1, buyIn: 800 }, actor('b'))
    const ended = endRoom(table, actor('a'))
    const reopened = openTable(ended, { name: 'New', pointValue: 5 }, actor('c', 3_000))
    expect(reopened.unclaimed).toEqual(ended.unclaimed)
    expect(reopened.gameNo).toBe(0)
    expect(reopened.history).toEqual([])
    expect(reopened.log).toEqual([])
    expect(reopened.seats.every((seat) => seat === null)).toBe(true)
    expect(tableReserves(reopened)).toBe(1_320)
    const collected = collectUnclaimed(reopened, actor('b'))
    expect(collected.amount).toBe(800)
  })

  it('merges duplicate unclaimed entries for the same player', () => {
    const base: TableState = endRoom(
      sitDown(open(10), { seat: 0, buyIn: 520 }, actor('a')),
      actor('a'),
    )
    const again = openTable(base, { name: 'Again', pointValue: 10 }, actor('a', 4_000))
    const seated = sitDown(again, { seat: 0, buyIn: 700 }, actor('a', 4_000))
    const ended = endRoom(seated, actor('a', 5_000))
    expect(ended.unclaimed).toEqual([{ uid: 'a', name: 'A', amount: 1_220 }])
  })

  it('blocks starting until four players are seated with at least cover coins', () => {
    let table = open(10)
    expect(startIssue(table, 1_000)).toMatch(/Waiting for players \(0\/4\)/)
    const stacks = [520, 520, 519, 520]
    stacks.forEach((stack, seat) => {
      table = sitDown(table, { seat, buyIn: 520 }, actor(`p${seat}`))
      table = {
        ...table,
        seats: table.seats.map((current, index) =>
          index === seat && current ? { ...current, stack } : current,
        ),
      }
    })
    expect(startIssue(table, 1_000)).toMatch(/P2 needs at least 520 coins/)
    table = topUp(table, { amount: 1 }, actor('p2'))
    expect(startIssue(table, 1_000)).toBeNull()
    expect(seatedCount(table)).toBe(MAX_SEATS)
  })
})

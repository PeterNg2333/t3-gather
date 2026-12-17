import { describe, expect, it } from 'vitest'
import { TIMING } from '@/plugins/games/big-two/model/constants.ts'
import {
  endRoomOnTimeout,
  idlePlayer,
  pauseExpired,
  pauseGame,
  resumeGame,
} from '@/plugins/games/big-two/model/pause.reducer.ts'
import { hasOpenGame, tableReserves } from '@/plugins/games/big-two/model/table.reducer.ts'
import { actor, manualTable } from './big-two.fixture.ts'

const sample = () => {
  const hands = {
    a: [0, 1, 2, 3, 4],
    b: [5, 6, 7, 8, 9],
    c: [10, 11, 12, 13, 14],
    d: [15, 16, 17, 18, 19],
  }
  return manualTable(
    Object.entries(hands).map(([uid, hand]) => ({ uid, hand, count: 5 })),
    { leader: 0, now: 1_000 },
  )
}

describe('big two pause rules', () => {
  it('stores the remaining turn time when pausing and resumes with the same turn left', () => {
    const table = sample()
    const deadline = table.game?.deadline ?? 0
    expect(deadline).toBe(1_000 + TIMING.turnMs)
    const paused = pauseGame(table, actor('a', 11_000), 'b', 'presence')
    expect(paused.pause).toMatchObject({
      since: 11_000,
      resumeBy: 11_000 + TIMING.reconnectMs,
      dropped: ['b'],
      cause: 'presence',
      turnLeftMs: deadline - 11_000,
    })
    const resumed = resumeGame(paused, actor('b', 11_000 + TIMING.reconnectMs - 1_000))
    expect(resumed.pause).toBeNull()
    expect(resumed.game?.deadline).toBe(11_000 + TIMING.reconnectMs - 1_000 + (deadline - 11_000))
  })

  it('does not advance the turn deadline while paused', () => {
    const table = sample()
    const paused = pauseGame(table, actor('a', 11_000), 'b', 'presence')
    const resumed = resumeGame(paused, actor('b', 100_000))
    expect(resumed.game?.deadline).toBe(100_000 + (paused.pause?.turnLeftMs ?? 0))
    expect(paused.pause?.turnLeftMs).toBeLessThan(table.game?.deadline ?? 0)
  })

  it('rejects a resume by a player who is not dropped', () => {
    const paused = pauseGame(sample(), actor('a', 11_000), 'b', 'presence')
    expect(() => resumeGame(paused, actor('a', 12_000))).toThrow()
  })

  it('merges two drops, keeps the earliest resumeBy, and needs both to return', () => {
    const table = sample()
    const first = pauseGame(table, actor('a', 10_000), 'b', 'presence')
    const second = pauseGame(first, actor('a', 20_000), 'c', 'presence')
    expect(second.pause?.dropped).toEqual(['b', 'c'])
    expect(second.pause?.resumeBy).toBe(10_000 + TIMING.reconnectMs)
    const oneBack = resumeGame(second, actor('b', 30_000))
    expect(oneBack.pause?.dropped).toEqual(['c'])
    expect(oneBack.pause?.resumeBy).toBe(10_000 + TIMING.reconnectMs)
    expect(oneBack.game).toBeTruthy()
    const bothBack = resumeGame(oneBack, actor('c', 40_000))
    expect(bothBack.pause).toBeNull()
  })

  it('treats an idle pause as higher priority and marks pause expiry', () => {
    const table = sample()
    const idle = pauseGame(table, actor('a', 10_000), 'b', 'idle')
    const presence = pauseGame(idle, actor('a', 20_000), 'c', 'presence')
    expect(presence.pause?.cause).toBe('idle')
    expect(pauseExpired(presence, 10_000)).toBe(false)
    expect(pauseExpired(presence, 10_000 + TIMING.reconnectMs - 1)).toBe(false)
    expect(pauseExpired(presence, 10_000 + TIMING.reconnectMs)).toBe(true)
  })

  it('cancels the open game on timeout, restores stacksBefore, and moves every stack to unclaimed', () => {
    let table = sample()
    table = {
      ...table,
      seats: table.seats.map((seat) => (seat ? { ...seat, stack: 9_000 } : seat)),
      game: table.game
        ? { ...table.game, stacksBefore: [5_200, 5_200, 5_200, 5_200], no: 1 }
        : null,
    }
    const paused = pauseGame(table, actor('a', 10_000), 'b', 'presence')
    expect(hasOpenGame(paused)).toBe(true)
    expect(() => endRoomOnTimeout(paused, actor('a', 119_000))).toThrow()
    const ended = endRoomOnTimeout(paused, actor('a', 130_000))
    expect(ended.hostUid).toBeNull()
    expect(ended.seats.every((seat) => seat === null)).toBe(true)
    expect(ended.game).toBeNull()
    expect(ended.pause).toBeNull()
    expect(ended.unclaimed).toEqual([
      { uid: 'a', name: 'A', amount: 5_200 },
      { uid: 'b', name: 'B', amount: 5_200 },
      { uid: 'c', name: 'C', amount: 5_200 },
      { uid: 'd', name: 'D', amount: 5_200 },
    ])
    expect(tableReserves(ended)).toBe(20_800)
    expect(ended.log[ended.log.length - 1]).toMatch(/did not reconnect/)
  })

  it('ends an active room paused between games without cancelling a game', () => {
    const table = { ...sample(), game: null, lastWinner: 'a', history: [] }
    const paused = pauseGame(table, actor('a', 10_000), 'b', 'presence')
    expect(paused.pause?.turnLeftMs).toBe(0)
    const ended = endRoomOnTimeout(paused, actor('a', 10_000 + TIMING.reconnectMs))
    expect(ended.hostUid).toBeNull()
    expect(ended.unclaimed).toHaveLength(4)
    expect(ended.history).toEqual([])
    expect(ended.lastWinner).toBeNull()
  })

  it('resets the resumed player auto-move count', () => {
    const table = sample()
    const withAuto = {
      ...table,
      game: table.game
        ? {
            ...table.game,
            players: table.game.players.map((player, index) =>
              index === 1 ? { ...player, autoMoves: 3 } : player,
            ),
          }
        : null,
    }
    expect(idlePlayer(withAuto)).toBe('b')
    const paused = pauseGame(withAuto, actor('a', 10_000), 'b', 'idle')
    expect(paused.pause?.cause).toBe('idle')
    const resumed = resumeGame(paused, actor('b', 20_000))
    expect(resumed.pause).toBeNull()
    expect(resumed.game?.players[1].autoMoves).toBe(0)
  })

  it('ignores resume when there is no pause and pause timeouts before expiry', () => {
    const table = sample()
    expect(() => resumeGame(table, actor('b', 2_000))).toThrow()
    const paused = pauseGame(table, actor('a', 10_000), 'b', 'presence')
    expect(() => endRoomOnTimeout(paused, actor('a', 10_000 + TIMING.reconnectMs - 1))).toThrow()
  })
})

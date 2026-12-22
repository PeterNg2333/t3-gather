import { describe, expect, test } from 'vitest'
import type { BallState } from '@/plugins/games/billiards/model/billiards.types.ts'
import {
  CUE,
  CUE_BALL_ID,
  EIGHT_BALL_ID,
  NINE_BALL_ID,
  SIX_BALL_ID,
  TABLE,
} from '@/plugins/games/billiards/model/constants.ts'
import type { ShotOutcome } from '@/plugins/games/billiards/model/outcome.helper.ts'
import { headStringX } from '@/plugins/games/billiards/model/rack.helper.ts'
import { BilliardsRoomSchema, readRoomState } from '@/plugins/games/billiards/model/room.dto.ts'
import {
  advanceOnlineRack,
  leaveTable,
  placeOnlineCue,
  returnToLobby,
  selectOnlinePocket,
  sitAtTable,
  startOnlineMatch,
  takeOnlineShot,
  updateRoomRules,
} from '@/plugins/games/billiards/model/room.reducer.ts'
import {
  applyShot,
  callPocket,
  needsPocketCall,
  newGame,
  nextRack,
  placeCue,
  type GameState,
} from '@/plugins/games/billiards/model/rules.reducer.ts'

const outcome = (patch: Partial<ShotOutcome> = {}): ShotOutcome => ({
  firstHit: 1,
  pocketed: [],
  offTable: [],
  cuePocketed: false,
  railAfterContact: true,
  ...patch,
})

const sink = (balls: readonly BallState[], ids: readonly number[]): BallState[] =>
  balls.map((ball) => (ids.includes(ball.id) ? { ...ball, pocketed: true } : { ...ball }))

describe('9-ball and 6-ball rotation modes', () => {
  test('9-ball enforces hitting the lowest remaining ball first and wins on legal 9-ball', () => {
    const start = { ...newGame('duel', ['Ann', 'Bo'], { variant: '9-ball' }), isBreak: false }
    expect(start.balls).toHaveLength(10)
    const wrongHit = applyShot(start, start.balls, outcome({ firstHit: 2 }))
    expect(wrongHit.phase).toBe('placing')
    expect(wrongHit.turn).toBe(1)
    expect(wrongHit.message).toContain('1-ball')

    const comboWin = applyShot(
      start,
      sink(start.balls, [NINE_BALL_ID]),
      outcome({ firstHit: 1, pocketed: [NINE_BALL_ID] }),
    )
    expect(comboWin.phase).toBe('over')
    expect(comboWin.winner).toBe(0)
  })

  test('sinking the 9-ball on a scratch spots the 9-ball back and passes ball in hand', () => {
    const start = { ...newGame('duel', ['Ann', 'Bo'], { variant: '9-ball' }), isBreak: false }
    const after = applyShot(
      start,
      sink(start.balls, [NINE_BALL_ID, CUE_BALL_ID]),
      outcome({ firstHit: 1, pocketed: [NINE_BALL_ID], cuePocketed: true }),
    )
    expect(after.phase).toBe('placing')
    expect(after.turn).toBe(1)
    expect(after.balls.find((ball) => ball.id === NINE_BALL_ID)?.pocketed).toBe(false)
  })

  test('6-ball quick rack has 7 balls and wins when sinking the 6-ball legally', () => {
    const start = { ...newGame('duel', ['Ann', 'Bo'], { variant: '6-ball' }), isBreak: false }
    expect(start.balls).toHaveLength(7)
    const win = applyShot(
      start,
      sink(start.balls, [SIX_BALL_ID]),
      outcome({ firstHit: 1, pocketed: [SIX_BALL_ID] }),
    )
    expect(win.phase).toBe('over')
    expect(win.winner).toBe(0)
  })
})

describe('custom rules: kitchen foul, call-pocket 8-ball, and race-to-N', () => {
  test('kitchen foul rule restricts cue ball placement behind the head string', () => {
    const start = {
      ...newGame('duel', ['Ann', 'Bo'], { foulZone: 'kitchen' }),
      isBreak: false,
    }
    const scratched = applyShot(
      start,
      sink(start.balls, [CUE_BALL_ID]),
      outcome({ cuePocketed: true }),
    )
    expect(scratched.phase).toBe('placing')
    expect(scratched.foulZoneActive).toBe('kitchen')
    expect(placeCue(scratched, headStringX() + 0.25, TABLE.height / 2)).toBe(scratched)
    const placed = placeCue(scratched, headStringX() - 0.1, TABLE.height / 2)
    expect(placed.phase).toBe('aiming')
  })

  test('call-pocket 8-ball requires calling the pocket and loses if dropped elsewhere', () => {
    const base = newGame('duel', ['Ann', 'Bo'], { eightBallRule: 'call-pocket' })
    const onEight: GameState = {
      ...base,
      isBreak: false,
      players: [
        { name: 'Ann', group: 'solids' },
        { name: 'Bo', group: 'stripes' },
      ],
      balls: sink(base.balls, [1, 2, 3, 4, 5, 6, 7]),
    }
    expect(needsPocketCall(onEight)).toBe(true)
    const called = callPocket(onEight, 2)
    expect(called.calledPocket).toBe(2)

    const wrongPocket = applyShot(
      called,
      sink(called.balls, [EIGHT_BALL_ID]),
      outcome({ firstHit: EIGHT_BALL_ID, pocketed: [EIGHT_BALL_ID] }),
      new Map([[EIGHT_BALL_ID, 5]]),
    )
    expect(wrongPocket.winner).toBe(1)

    const rightPocket = applyShot(
      called,
      sink(called.balls, [EIGHT_BALL_ID]),
      outcome({ firstHit: EIGHT_BALL_ID, pocketed: [EIGHT_BALL_ID] }),
      new Map([[EIGHT_BALL_ID, 2]]),
    )
    expect(rightPocket.winner).toBe(0)
  })

  test('race-to-2 advances through rack-over, alternates breaker, and finishes match at 2 wins', () => {
    const start = {
      ...newGame('duel', ['Ann', 'Bo'], { variant: '6-ball', raceTo: 2 }),
      isBreak: false,
    }
    const rackOne = applyShot(
      start,
      sink(start.balls, [SIX_BALL_ID]),
      outcome({ firstHit: 1, pocketed: [SIX_BALL_ID] }),
    )
    expect(rackOne.phase).toBe('rack-over')
    expect(rackOne.rackWins).toEqual([1, 0])

    const rackTwoStart = { ...nextRack(rackOne), isBreak: false }
    expect(rackTwoStart.breaker).toBe(1)
    expect(rackTwoStart.turn).toBe(1)
    expect(rackTwoStart.rackNumber).toBe(2)

    const boWinsRack = applyShot(
      rackTwoStart,
      sink(rackTwoStart.balls, [SIX_BALL_ID]),
      outcome({ firstHit: 1, pocketed: [SIX_BALL_ID] }),
    )
    expect(boWinsRack.phase).toBe('rack-over')
    expect(boWinsRack.rackWins).toEqual([1, 1])

    const rackThreeStart = { ...nextRack(boWinsRack), isBreak: false }
    const annWinsMatch = applyShot(
      rackThreeStart,
      sink(rackThreeStart.balls, [SIX_BALL_ID]),
      outcome({ firstHit: 1, pocketed: [SIX_BALL_ID] }),
    )
    expect(annWinsMatch.phase).toBe('over')
    expect(annWinsMatch.winner).toBe(0)
    expect(annWinsMatch.rackWins).toEqual([2, 1])
  })
})

describe('online multiplayer room reducer and schema', () => {
  const alice = { uid: 'uid-alice', name: 'Alice' }
  const bob = { uid: 'uid-bob', name: 'Bob' }

  test('handles seating, host rule permissions, deterministic shot replay, and schema bounds', () => {
    let room = sitAtTable(null, alice, 0, 1000)
    expect(room.hostUid).toBe(alice.uid)
    room = sitAtTable(room, bob, 0, 1001)
    expect(room.seats[0]?.uid).toBe(alice.uid)
    room = sitAtTable(room, bob, 1, 1002)
    expect(room.seats[1]?.uid).toBe(bob.uid)

    const nonHostEdit = updateRoomRules(room, bob.uid, { variant: '9-ball' }, 1003)
    expect(nonHostEdit?.rules.variant).toBe('8-ball')

    const hostEdit = updateRoomRules(
      room,
      alice.uid,
      { variant: '9-ball', maxAssist: 1, foulZone: 'kitchen', raceTo: 2 },
      1004,
    )
    expect(hostEdit?.rules.variant).toBe('9-ball')
    expect(hostEdit?.rules.maxAssist).toBe(1)

    const started = startOnlineMatch(hostEdit, alice.uid, 1005)
    expect(started?.status).toBe('playing')
    expect(started?.game?.balls).toHaveLength(10)
    expect(BilliardsRoomSchema.parse(started)).toBeTruthy()

    const wrongTurnShot = takeOnlineShot(
      started,
      bob.uid,
      { dirX: 1, dirY: 0, speed: 3, side: 0, vertical: 0 },
      1006,
    )
    expect(wrongTurnShot).toBe(started)

    const shot = takeOnlineShot(
      started,
      alice.uid,
      { dirX: 1, dirY: 0, speed: 999, side: 5, vertical: -5 },
      1007,
    )
    expect(shot?.lastShot?.seq).toBe(1)
    expect(shot?.lastShot?.shot.speed).toBeLessThanOrEqual(CUE.maxSpeed)
    expect(
      Math.hypot(shot?.lastShot?.shot.side ?? 0, shot?.lastShot?.shot.vertical ?? 0),
    ).toBeLessThanOrEqual(CUE.maxTipOffset + 1e-6)
    expect(readRoomState(shot)).not.toBeNull()

    const returned = returnToLobby(shot, alice.uid, 1008)
    expect(returned?.status).toBe('lobby')
    const afterHostLeaves = leaveTable(returned, alice.uid, 1009)
    expect(afterHostLeaves?.hostUid).toBe(bob.uid)
    expect(leaveTable(afterHostLeaves, bob.uid, 1010)).toBeNull()
  })

  test('ignores out-of-turn cue placement, pocket calls, and rack advances', () => {
    const r0 = sitAtTable(sitAtTable(null, alice, 0, 1), bob, 1, 2)
    const started = startOnlineMatch(r0, alice.uid, 3)
    expect(placeOnlineCue(started, bob.uid, 0.3, 0.5, 4)).toBe(started)
    expect(selectOnlinePocket(started, bob.uid, 1, 5)).toBe(started)
    expect(advanceOnlineRack(started, alice.uid, 6)).toBe(started)
    expect(readRoomState(null)).toBeNull()
    expect(() => readRoomState({ status: 'playing', bogus: true })).toThrow()
  })
})

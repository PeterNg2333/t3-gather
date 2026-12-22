import { describe, expect, test } from 'vitest'
import type { BallState } from '@/plugins/games/billiards/model/billiards.types.ts'
import { CUE_BALL_ID, EIGHT_BALL_ID } from '@/plugins/games/billiards/model/constants.ts'
import type { ShotOutcome } from '@/plugins/games/billiards/model/outcome.helper.ts'
import { readOutcome } from '@/plugins/games/billiards/model/outcome.helper.ts'
import {
  applyShot,
  defaultCueSpot,
  newGame,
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

const duelAfterBreak = (): GameState => ({ ...newGame('duel', ['Ann', 'Bo']), isBreak: false })

const withGroups = (state: GameState): GameState => ({
  ...state,
  players: [
    { ...state.players[0], group: 'solids' },
    { ...state.players[1], group: 'stripes' },
  ],
})

describe('reading a shot', () => {
  test('collects the first hit, pockets, scratch and rail contact in order', () => {
    const read = readOutcome([
      { kind: 'cushion', step: 1, ball: 0 },
      { kind: 'ball', step: 5, a: 0, b: 3, ax: 0, ay: 0, bx: 0, by: 0 },
      { kind: 'ball', step: 9, a: 3, b: 11, ax: 0, ay: 0, bx: 0, by: 0 },
      { kind: 'pocket', step: 12, ball: 11, pocket: 2 },
      { kind: 'pocket', step: 20, ball: 0, pocket: 4 },
    ])
    expect(read).toEqual({
      firstHit: 3,
      pocketed: [11],
      offTable: [],
      cuePocketed: true,
      railAfterContact: false,
    })
  })
})

describe('8-ball rules', () => {
  test('a break that pockets a ball keeps the turn and leaves the table open', () => {
    const after = applyShot(
      newGame('duel', ['Ann', 'Bo']),
      sink(newGame('duel', ['A', 'B']).balls, [3]),
      outcome({ pocketed: [3] }),
    )
    expect(after.turn).toBe(0)
    expect(after.players[0].group).toBeNull()
    expect(after.isBreak).toBe(false)
  })

  test('an 8-ball on the break is spotted again', () => {
    const start = newGame('duel', ['Ann', 'Bo'])
    const after = applyShot(
      start,
      sink(start.balls, [EIGHT_BALL_ID]),
      outcome({ pocketed: [EIGHT_BALL_ID] }),
    )
    expect(after.phase).not.toBe('over')
    expect(after.balls.find((ball) => ball.id === EIGHT_BALL_ID)?.pocketed).toBe(false)
  })

  test('the first legal pocket after the break assigns groups', () => {
    const start = duelAfterBreak()
    const after = applyShot(
      start,
      sink(start.balls, [12]),
      outcome({ firstHit: 12, pocketed: [12] }),
    )
    expect(after.players[0].group).toBe('stripes')
    expect(after.players[1].group).toBe('solids')
    expect(after.turn).toBe(0)
  })

  test('hitting the other group first is a foul and gives ball in hand', () => {
    const start = withGroups(duelAfterBreak())
    const after = applyShot(start, start.balls, outcome({ firstHit: 10 }))
    expect(after.turn).toBe(1)
    expect(after.phase).toBe('placing')
  })

  test('no cushion after contact and nothing pocketed is a foul', () => {
    const start = withGroups(duelAfterBreak())
    const after = applyShot(start, start.balls, outcome({ railAfterContact: false }))
    expect(after.phase).toBe('placing')
  })

  test('a scratch passes ball in hand and the cue ball must be placed on a free spot', () => {
    const start = withGroups(duelAfterBreak())
    const after = applyShot(start, sink(start.balls, [CUE_BALL_ID]), outcome({ cuePocketed: true }))
    expect(after.phase).toBe('placing')
    const blocked = after.balls.find((ball) => ball.id === 1)
    if (!blocked) throw new Error('missing ball')
    expect(placeCue(after, blocked.x, blocked.y)).toBe(after)
    const spot = defaultCueSpot(after)
    if (!spot) throw new Error('no spot')
    const placed = placeCue(after, spot.x, spot.y)
    expect(placed.phase).toBe('aiming')
    expect(placed.balls.find((ball) => ball.id === CUE_BALL_ID)?.pocketed).toBe(false)
  })

  test('sinking the 8 before clearing the group loses', () => {
    const start = withGroups(duelAfterBreak())
    const after = applyShot(
      start,
      sink(start.balls, [EIGHT_BALL_ID]),
      outcome({ pocketed: [EIGHT_BALL_ID] }),
    )
    expect(after.phase).toBe('over')
    expect(after.winner).toBe(1)
  })

  test('sinking the 8 legally after clearing the group wins', () => {
    const cleared = withGroups(duelAfterBreak())
    const start = { ...cleared, balls: sink(cleared.balls, [1, 2, 3, 4, 5, 6, 7]) }
    const after = applyShot(
      start,
      sink(start.balls, [EIGHT_BALL_ID]),
      outcome({ firstHit: EIGHT_BALL_ID, pocketed: [EIGHT_BALL_ID] }),
    )
    expect(after.winner).toBe(0)
    expect(after.message).toContain('Ann')
  })

  test('sinking the 8 with a scratch loses even after clearing the group', () => {
    const cleared = withGroups(duelAfterBreak())
    const start = { ...cleared, balls: sink(cleared.balls, [1, 2, 3, 4, 5, 6, 7]) }
    const after = applyShot(
      start,
      sink(start.balls, [EIGHT_BALL_ID, CUE_BALL_ID]),
      outcome({ firstHit: EIGHT_BALL_ID, pocketed: [EIGHT_BALL_ID], cuePocketed: true }),
    )
    expect(after.winner).toBe(1)
  })

  test('shots are ignored while the game waits for cue ball placement or is over', () => {
    const placing: GameState = { ...duelAfterBreak(), phase: 'placing' }
    expect(applyShot(placing, placing.balls, outcome())).toBe(placing)
  })
})

describe('practice', () => {
  test('clearing every ball ends the rack', () => {
    const start = { ...newGame('practice', ['Ann', 'Bo']), isBreak: false }
    const allButOne = sink(start.balls, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14])
    const after = applyShot(
      { ...start, balls: allButOne },
      sink(allButOne, [15]),
      outcome({ firstHit: 15, pocketed: [15] }),
    )
    expect(after.phase).toBe('over')
    expect(after.message).toContain('1 shots')
  })

  test('hitting any ball first is fine in practice', () => {
    const start = { ...newGame('practice', ['Ann', 'Bo']), isBreak: false }
    const after = applyShot(
      start,
      start.balls,
      outcome({ firstHit: EIGHT_BALL_ID, railAfterContact: false }),
    )
    expect(after.phase).toBe('aiming')
  })
})

import { describe, expect, test } from 'vitest'
import type { Shot } from '@/plugins/games/billiards/model/billiards.types.ts'
import {
  BALL,
  CUE_BALL_ID,
  EIGHT_BALL_ID,
  JUMP_SHOT,
  TABLE,
} from '@/plugins/games/billiards/model/constants.ts'
import { jumpHeight } from '@/plugins/games/billiards/model/cue.helper.ts'
import { readOutcome } from '@/plugins/games/billiards/model/outcome.helper.ts'
import { fromCompactBalls, rackEightBall } from '@/plugins/games/billiards/model/rack.helper.ts'
import { applyShot, newGame } from '@/plugins/games/billiards/model/rules.reducer.ts'
import { FRAME_STRIDE, simulateShot } from '@/plugins/games/billiards/model/simulate.helper.ts'
import { speedOf } from '@/plugins/games/billiards/view/billiards.hooks.ts'
import {
  collectDrops,
  dropPoseAt,
  playbackSeconds,
} from '@/plugins/games/billiards/view/pocket-drop.helper.ts'

const at = (id: number, x: number, y: number) => ({ id, x, y, pocketed: false })
const midY = TABLE.height / 2

const shot = (patch: Partial<Shot> = {}): Shot => ({
  dirX: 1,
  dirY: 0,
  speed: speedOf(JUMP_SHOT.presetPercent),
  side: 0,
  vertical: 0,
  elevation: JUMP_SHOT.presetElevation,
  ...patch,
})

const cueHeights = (frames: readonly Float32Array[]) => frames.map((frame) => frame[6])

describe('jump shots', () => {
  test('the jump preset clears a blocking ball and hits the ball behind it first', () => {
    const start = fromCompactBalls([at(CUE_BALL_ID, 0.4, midY), at(1, 0.8, midY), at(2, 1.6, midY)])
    expect(readOutcome(simulateShot(start, shot()).events).firstHit).toBe(2)
    expect(readOutcome(simulateShot(start, shot({ elevation: 0 })).events).firstHit).toBe(1)
  })

  test('the shown jump height matches the flight and every jump ends on the cloth', () => {
    const result = simulateShot(fromCompactBalls([at(CUE_BALL_ID, 0.4, midY)]), shot())
    expect(Math.max(...cueHeights(result.frames))).toBeCloseTo(jumpHeight(shot()), 2)
    expect(jumpHeight(shot())).toBeGreaterThan(BALL.radius * 2)
    expect(result.final[0].z).toBe(0)
    expect(result.final[0].vz).toBe(0)
  })

  test('a level cue and a soft raised cue both keep the ball down', () => {
    const start = fromCompactBalls([at(CUE_BALL_ID, 0.4, midY)])
    for (const patch of [
      { elevation: 0, speed: 7 },
      { elevation: 20, speed: 0.8 },
    ]) {
      expect(Math.max(...cueHeights(simulateShot(start, shot(patch)).frames))).toBe(0)
    }
  })

  test('a ball that flies over the rail is a foul and an object ball comes back', () => {
    const start = fromCompactBalls([at(CUE_BALL_ID, 2.2, midY)])
    const flown = simulateShot(start, shot({ speed: 5 }))
    expect(flown.events.at(-1)).toMatchObject({ kind: 'pocket', ball: CUE_BALL_ID, pocket: -1 })

    const game = { ...newGame('duel', ['A', 'B']), isBreak: false }
    const lost = game.balls.map((ball) => (ball.id === 3 ? { ...ball, pocketed: true } : ball))
    const outcome = readOutcome([
      { kind: 'ball', step: 1, a: CUE_BALL_ID, b: 3, ax: 0, ay: 0, bx: 0, by: 0 },
      { kind: 'pocket', step: 9, ball: 3, pocket: -1 },
    ])
    expect(outcome.pocketed).toEqual([])
    const after = applyShot(game, lost, outcome)
    expect(after.phase).toBe('placing')
    expect(after.turn).toBe(1)
    expect(after.players[0].group).toBeNull()
    expect(after.balls.find((ball) => ball.id === 3)?.pocketed).toBe(false)
  })

  test('knocking the 8-ball off the table loses the rack', () => {
    const game = { ...newGame('duel', ['A', 'B']), isBreak: false }
    const outcome = readOutcome([{ kind: 'pocket', step: 9, ball: EIGHT_BALL_ID, pocket: -1 }])
    expect(applyShot(game, game.balls, outcome).winner).toBe(1)
  })

  test('hard raised breaks always settle with every ball on the cloth or off the table', () => {
    for (let index = 0; index < 24; index += 1) {
      const angle = index * 0.7
      const result = simulateShot(
        rackEightBall(),
        shot({
          dirX: Math.cos(angle),
          dirY: Math.sin(angle),
          speed: 4 + (index % 4),
          elevation: 15 + (index % 4) * 10,
        }),
        { recordFrames: false, pocketScale: 0.82 },
      )
      expect(result.steps).toBeLessThan(20 * 960)
      for (const ball of result.final) {
        expect(ball.z).toBe(0)
        if (ball.pocketed) continue
        expect(ball.x).toBeGreaterThan(BALL.radius * 0.9)
        expect(ball.x).toBeLessThan(TABLE.width - BALL.radius * 0.9)
        expect(ball.y).toBeGreaterThan(BALL.radius * 0.9)
        expect(ball.y).toBeLessThan(TABLE.height - BALL.radius * 0.9)
      }
    }
  })
})

describe('pocket drop animation', () => {
  test('a potted ball sinks inside the pocket and playback waits for it', () => {
    const start = fromCompactBalls([at(CUE_BALL_ID, 0.5, 0.5), at(1, 0.25, 0.25)])
    const result = simulateShot(start, shot({ dirX: -1, dirY: -1, speed: 2, elevation: 0 }))
    const drop = collectDrops(start, result).find((item) => item.ballId === 1)
    if (!drop) throw new Error('ball 1 did not drop')
    const enteredAt = drop.frame / 60
    expect(result.frames[drop.frame][FRAME_STRIDE + 5]).toBe(1)
    expect(dropPoseAt(drop, enteredAt - 0.01)).toBeNull()
    const early = dropPoseAt(drop, enteredAt + 0.05)
    const late = dropPoseAt(drop, enteredAt + 0.2)
    expect(late?.z).toBeLessThan(early?.z ?? 0)
    expect(Math.hypot(late?.x ?? 1, late?.y ?? 1)).toBeLessThan(TABLE.cornerPocketRadius)
    expect(dropPoseAt(drop, enteredAt + 1)).toBeNull()
    expect(playbackSeconds(result, [drop])).toBeGreaterThanOrEqual(enteredAt + 0.2)
  })
})

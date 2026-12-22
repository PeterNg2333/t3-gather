import { describe, expect, test } from 'vitest'
import type { BallState, Shot } from '@/plugins/games/billiards/model/billiards.types.ts'
import { BALL, CUE_BALL_ID } from '@/plugins/games/billiards/model/constants.ts'
import { predictShot } from '@/plugins/games/billiards/model/prediction.helper.ts'
import { rackEightBall } from '@/plugins/games/billiards/model/rack.helper.ts'
import { simulateShot } from '@/plugins/games/billiards/model/simulate.helper.ts'

const ball = (id: number, x: number, y: number): BallState => ({
  id,
  x,
  y,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  wx: 0,
  wy: 0,
  wz: 0,
  pocketed: false,
})

const straight: Shot = { dirX: 1, dirY: 0, speed: 2.5, side: 0, vertical: 0 }

const table = (): BallState[] => [
  ball(CUE_BALL_ID, 0.6, 0.6),
  ball(3, 1.2, 0.6),
  ball(5, 1.7, 0.62),
]

describe('assist levels', () => {
  test('level 0 shows nothing', () => {
    expect(predictShot(table(), straight, 0).paths).toEqual([])
  })

  test('level 1 traces only the cue ball up to the ghost ball at first contact', () => {
    const prediction = predictShot(table(), straight, 1)
    expect(prediction.paths).toHaveLength(1)
    expect(prediction.firstHit).toBe(3)
    const end = prediction.paths[0].points.at(-1)
    expect(prediction.ghost).toEqual(end)
    expect(prediction.ghost?.x).toBeCloseTo(1.2 - 2 * BALL.radius, 3)
  })

  test('level 2 adds the first object ball', () => {
    const prediction = predictShot(table(), straight, 2)
    expect(prediction.paths.map((path) => path.ball)).toEqual([CUE_BALL_ID, 3])
  })

  test('level 3 shows every ball that moves, including the second ball', () => {
    const prediction = predictShot(table(), straight, 3)
    expect(prediction.paths.map((path) => path.ball)).toContain(5)
  })

  test('the prediction matches what the real shot does', () => {
    const prediction = predictShot(table(), straight, 3)
    const real = simulateShot(table(), straight).final
    for (const path of prediction.paths) {
      const end = path.points.at(-1)
      const actual = real.find((item) => item.id === path.ball)
      expect(end?.x).toBeCloseTo(actual?.x ?? Number.NaN, 4)
    }
  })

  test('a full-power break prediction stays fast enough for live aiming', () => {
    const started = performance.now()
    predictShot(rackEightBall(), { ...straight, speed: 7 }, 3)
    expect(performance.now() - started).toBeLessThan(400)
  })
})

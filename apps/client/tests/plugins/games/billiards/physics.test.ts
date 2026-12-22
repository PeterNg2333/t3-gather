import { describe, expect, test } from 'vitest'
import type { BallState, Shot } from '@/plugins/games/billiards/model/billiards.types.ts'
import { collideBalls, collideCushion } from '@/plugins/games/billiards/model/collision.helper.ts'
import { BALL, CUE_BALL_ID, TABLE } from '@/plugins/games/billiards/model/constants.ts'
import { advanceBall } from '@/plugins/games/billiards/model/motion.helper.ts'
import { rackEightBall } from '@/plugins/games/billiards/model/rack.helper.ts'
import { simulateShot } from '@/plugins/games/billiards/model/simulate.helper.ts'

const R = BALL.radius
const DEGREES = 180 / Math.PI

const ball = (id: number, x: number, y: number, patch: Partial<BallState> = {}): BallState => ({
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
  ...patch,
})

const shot = (patch: Partial<Shot> = {}): Shot => ({
  dirX: 1,
  dirY: 0,
  speed: 2,
  side: 0,
  vertical: 0,
  ...patch,
})

const angleOf = (x: number, y: number): number => Math.atan2(y, x) * DEGREES

const angleBetween = (ax: number, ay: number, bx: number, by: number): number => {
  const dot = (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by))
  return Math.acos(Math.min(1, Math.max(-1, dot))) * DEGREES
}

const final = (balls: readonly BallState[], id: number): BallState => {
  const found = balls.find((candidate) => candidate.id === id)
  if (!found) throw new Error(`ball ${id} missing`)
  return found
}

const centre = { x: TABLE.width / 2, y: TABLE.height / 2 }

describe('cloth friction', () => {
  test('a centre-ball hit slides, then rolls at five sevenths of its start speed', () => {
    const cue = ball(CUE_BALL_ID, 0, 0, { vx: 2 })
    for (let step = 0; step < 336; step += 1) advanceBall(cue, 1 / 960)
    expect(cue.vx).toBeGreaterThan(2 * (5 / 7) - 0.01)
    expect(cue.vx).toBeLessThan(2 * (5 / 7))
    expect(cue.wy).toBeCloseTo(cue.vx / R, 6)
  })

  test('backspin with no forward speed pulls the ball backwards', () => {
    const cue = ball(CUE_BALL_ID, 0, 0, { wy: -40 })
    for (let step = 0; step < 200; step += 1) advanceBall(cue, 1 / 960)
    expect(cue.vx).toBeLessThan(0)
  })

  test('side spin alone does not move the ball and dies away', () => {
    const cue = ball(CUE_BALL_ID, 0, 0, { wz: 30 })
    for (let step = 0; step < 960 * 5; step += 1) advanceBall(cue, 1 / 960)
    expect(cue.x).toBe(0)
    expect(cue.wz).toBe(0)
  })
})

describe('ball to ball contact', () => {
  test('a sliding cue ball with no spin leaves about 90 degrees from the object ball', () => {
    const cue = ball(CUE_BALL_ID, 0, 0, { vx: 2 })
    const cut = (30 * Math.PI) / 180
    const object = ball(1, 2 * R * Math.cos(cut) - 1e-5, 2 * R * Math.sin(cut))
    expect(collideBalls(cue, object, 1 / 960)).not.toBeNull()
    const split = angleBetween(cue.vx, cue.vy, object.vx, object.vy)
    expect(split).toBeGreaterThan(84)
    expect(split).toBeLessThan(90)
  })

  test('cut-induced throw pushes the object ball off the line of centres toward the cue path', () => {
    const cue = ball(CUE_BALL_ID, 0, 0, { vx: 1 })
    const cut = (30 * Math.PI) / 180
    const object = ball(1, 2 * R * Math.cos(cut) - 1e-5, 2 * R * Math.sin(cut))
    collideBalls(cue, object, 1 / 960)
    const throwAngle = 30 - angleOf(object.vx, object.vy)
    expect(throwAngle).toBeGreaterThan(0.5)
    expect(throwAngle).toBeLessThan(5)
  })

  test('side spin throws the object ball the opposite way to the spin side', () => {
    const run = (wz: number) => {
      const cue = ball(CUE_BALL_ID, 0, 0, { vx: 1, wy: 1 / R, wz })
      const object = ball(1, 2 * R - 1e-5, 0)
      collideBalls(cue, object, 1 / 960)
      return angleOf(object.vx, object.vy)
    }
    expect(run(40)).toBeGreaterThan(0.3)
    expect(run(-40)).toBeLessThan(-0.3)
    expect(run(0)).toBeCloseTo(0, 6)
  })

  test('a rolling cue ball at half-ball hit deflects close to 30 degrees', () => {
    const start = [ball(CUE_BALL_ID, 0.6, centre.y), ball(1, 1.2, centre.y + R)]
    const result = simulateShot(start, shot({ speed: 1.2 }))
    const contact = result.events.find((event) => event.kind === 'ball')
    if (!contact) throw new Error('no contact')
    const later = Math.ceil(contact.step / 16) + 30
    const before = result.frames[later]
    const after = result.frames[later + 3]
    const deflection = Math.abs(angleOf(after[0] - before[0], after[1] - before[1]))
    expect(deflection).toBeGreaterThan(24)
    expect(deflection).toBeLessThan(38)
  })

  test('follow keeps the cue ball going forward and draw brings it back', () => {
    const start = [ball(CUE_BALL_ID, 0.8, centre.y), ball(1, 1.1, centre.y)]
    const follow = final(simulateShot(start, shot({ speed: 1.5, vertical: 0.4 })).final, 0)
    const draw = final(simulateShot(start, shot({ speed: 2.5, vertical: -0.45 })).final, 0)
    expect(follow.x).toBeGreaterThan(1.1)
    expect(draw.x).toBeLessThan(0.8)
  })
})

describe('cushions', () => {
  test('a head-on hit comes straight back, slower', () => {
    const cue = ball(CUE_BALL_ID, centre.x, R * 0.99, { vy: -1.5, wx: 1.5 / R })
    expect(collideCushion(cue, { ax: 0.5, ay: 0, bx: 2, by: 0 })).toBe(true)
    expect(cue.vy).toBeGreaterThan(0.5)
    expect(cue.vy).toBeLessThan(1.4)
    expect(Math.abs(cue.vx)).toBeLessThan(1e-9)
  })

  test('running side spin sends the ball longer along the rail than reverse spin', () => {
    const rebound = (wz: number) => {
      const cue = ball(CUE_BALL_ID, centre.x, R * 0.99, { vx: 1, vy: -1, wz })
      collideCushion(cue, { ax: 0.5, ay: 0, bx: 2, by: 0 })
      return angleOf(cue.vx, cue.vy)
    }
    const plain = rebound(0)
    expect(plain).toBeGreaterThan(20)
    expect(plain).toBeLessThan(70)
    expect(rebound(-40)).toBeLessThan(plain - 5)
    expect(rebound(40)).toBeGreaterThan(plain - 0.5)
  })
})

describe('whole shots', () => {
  test('a straight shot into the corner pocket drops the ball', () => {
    const start = [ball(CUE_BALL_ID, 0.5, 0.5), ball(1, 0.25, 0.25)]
    const result = simulateShot(start, shot({ dirX: -1, dirY: -1, speed: 2 }))
    expect(final(result.final, 1).pocketed).toBe(true)
    expect(result.events.some((event) => event.kind === 'pocket' && event.ball === 1)).toBe(true)
  })

  test('the break is deterministic, finite, and keeps balls on the table or in pockets', () => {
    const breakShot = shot({ speed: 7, dirX: 1, dirY: 0.001 })
    const first = simulateShot(rackEightBall(), breakShot, { recordFrames: false })
    const second = simulateShot(rackEightBall(), breakShot, { recordFrames: false })
    expect(second.final).toEqual(first.final)
    for (const item of first.final) {
      expect(Number.isFinite(item.x) && Number.isFinite(item.y)).toBe(true)
      if (item.pocketed) continue
      expect(item.x).toBeGreaterThanOrEqual(R * 0.98)
      expect(item.x).toBeLessThanOrEqual(TABLE.width - R * 0.98)
      expect(item.y).toBeGreaterThanOrEqual(R * 0.98)
      expect(item.y).toBeLessThanOrEqual(TABLE.height - R * 0.98)
    }
    const moved = first.final.filter((item, index) => item.x !== rackEightBall()[index].x)
    expect(moved.length).toBeGreaterThan(10)
  })
})

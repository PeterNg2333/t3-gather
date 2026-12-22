import { describe, expect, test } from 'vitest'
import type { BallState, Shot } from '@/plugins/games/billiards/model/billiards.types.ts'
import { BALL, CUE, CUE_BALL_ID, TABLE } from '@/plugins/games/billiards/model/constants.ts'
import { analyzeCueClearance } from '@/plugins/games/billiards/model/obstruction.helper.ts'
import { predictShot } from '@/plugins/games/billiards/model/prediction.helper.ts'
import { simulateShot } from '@/plugins/games/billiards/model/simulate.helper.ts'
import {
  describeSpin,
  isPresetActive,
  SPIN_PRESETS,
  spinIntensity,
  ZERO_SPIN,
} from '@/plugins/games/billiards/model/spin.helper.ts'
import { POCKETS } from '@/plugins/games/billiards/model/table.helper.ts'
import {
  angleFromCue,
  findTappedBall,
  findTappedPocket,
  horizontalPanDelta,
  isOnCueBallHandle,
  isOnCueStick,
  isOutsideCueDeadzone,
  orbitalRotationDelta,
  pullPercentFromAxis,
  rotateAim,
} from '@/plugins/games/billiards/view/aim.helper.ts'
import {
  createTableCamera,
  project3D,
  screenToFelt3D,
} from '@/plugins/games/billiards/view/camera-3d.helper.ts'
import { AIM_TUNING } from '@/plugins/games/billiards/view/render.constants.ts'

const resting = (id: number, x: number, y: number, pocketed = false): BallState => ({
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
  pocketed,
})

describe('orbital aiming helpers', () => {
  test('dragging smoothly rotates by exact angular delta and wraps across pi without jumping', () => {
    const start = Math.PI - 0.05
    const wrapped = -Math.PI + 0.05
    const delta = orbitalRotationDelta(start, wrapped, false)
    expect(delta).toBeCloseTo(0.1, 6)
    const fine = orbitalRotationDelta(start, wrapped, true)
    expect(fine).toBeCloseTo(0.1 * AIM_TUNING.fineScale, 6)
  })

  test('ignores points inside the cue ball deadzone so aim never whips wildly', () => {
    const cue = { x: 0.6, y: 0.6 }
    expect(angleFromCue(cue, { x: 0.6 + BALL.radius * 0.5, y: 0.6 })).toBeNull()
    expect(angleFromCue(cue, { x: 0.9, y: 0.6 })).toBeCloseTo(0, 6)
  })

  test('rotateAim preserves unit length across repeated rotations', () => {
    let aim = { x: 1, y: 0 }
    for (let step = 0; step < 50; step += 1) aim = rotateAim(aim, 0.13)
    expect(Math.hypot(aim.x, aim.y)).toBeCloseTo(1, 6)
  })

  test('findTappedBall locks onto nearby object balls only and ignores empty felt or pocketed balls', () => {
    const balls = [resting(CUE_BALL_ID, 0.5, 0.5), resting(1, 1.0, 0.6), resting(2, 1.5, 0.6, true)]
    expect(findTappedBall(balls, { x: 1.01, y: 0.61 })?.id).toBe(1)
    expect(findTappedBall(balls, { x: 0.5, y: 0.5 })).toBeNull()
    expect(findTappedBall(balls, { x: 1.5, y: 0.6 })).toBeNull()
    expect(findTappedBall(balls, { x: 1.25, y: 0.9 })).toBeNull()
  })

  test('findTappedPocket locates pockets and ignores table center', () => {
    for (const pocket of POCKETS) {
      expect(findTappedPocket({ x: pocket.x, y: pocket.y })).toBe(pocket.id)
    }
    expect(findTappedPocket({ x: TABLE.width / 2, y: TABLE.height / 2 })).toBeNull()
  })

  test('isOnCueStick detects grabbing behind the cue ball without flipping aim', () => {
    const cue = { x: 0.8, y: 0.6 }
    const aim = { x: 1, y: 0 }
    expect(isOnCueStick(cue, aim, { x: 0.5, y: 0.6 })).toBe(true)
    expect(isOnCueStick(cue, aim, { x: 1.2, y: 0.6 })).toBe(false)
    expect(isOnCueStick(cue, aim, { x: 0.5, y: 0.9 })).toBe(false)
    expect(isOutsideCueDeadzone(cue, { x: 0.8 + BALL.radius * 0.5, y: 0.6 })).toBe(false)
    expect(isOutsideCueDeadzone(cue, { x: 1.1, y: 0.6 })).toBe(true)
    expect(pullPercentFromAxis(-0.3, -0.51)).toBe(50)
    expect(pullPercentFromAxis(-0.3, -0.2)).toBe(0)
  })
})

describe('spin presets and descriptions', () => {
  test('every 9-point preset stays within safe tip offset bounds', () => {
    expect(SPIN_PRESETS).toHaveLength(9)
    for (const preset of SPIN_PRESETS) {
      expect(Math.hypot(preset.tip.side, preset.tip.vertical)).toBeLessThanOrEqual(CUE.maxTipOffset)
      expect(isPresetActive(preset.tip, preset)).toBe(true)
    }
  })

  test('describeSpin labels center, follow, draw, side english, and combos clearly', () => {
    expect(describeSpin(ZERO_SPIN).title).toContain('Center')
    expect(describeSpin({ side: 0, vertical: 0.45 }).title).toContain('Follow')
    expect(describeSpin({ side: 0, vertical: -0.45 }).title).toContain('Draw')
    expect(describeSpin({ side: -0.45, vertical: 0 }).title).toContain('Left')
    expect(describeSpin({ side: 0.35, vertical: -0.35 }).title).toBe('Draw + Right English')
    expect(spinIntensity(ZERO_SPIN)).toBe(0)
    expect(spinIntensity({ side: CUE.maxTipOffset, vertical: 0 })).toBeCloseTo(1, 5)
  })

  test('level 1 prediction previews post-impact follow vs draw cue trajectories', () => {
    const balls = [resting(CUE_BALL_ID, 0.8, 0.635), resting(1, 1.1, 0.635)]
    const followShot: Shot = { dirX: 1, dirY: 0, speed: 2.2, side: 0, vertical: 0.45 }
    const drawShot: Shot = { dirX: 1, dirY: 0, speed: 2.6, side: 0, vertical: -0.45 }
    const follow = predictShot(balls, followShot, 1)
    const draw = predictShot(balls, drawShot, 1)
    expect(follow.objectStub).not.toBeNull()
    expect(follow.cueAfter && follow.cueAfter.length > 1).toBe(true)
    expect(draw.cueAfter && draw.cueAfter.length > 1).toBe(true)
    const followEnd = follow.cueAfter?.at(-1)
    const drawEnd = draw.cueAfter?.at(-1)
    expect(followEnd && follow.ghost ? followEnd.x - follow.ghost.x : 0).toBeGreaterThan(0.05)
    expect(drawEnd && draw.ghost ? drawEnd.x - draw.ghost.x : 0).toBeLessThan(-0.05)
  })
})

describe('elevation massé swerve, obstruction bridge, and 3D camera', () => {
  test('elevated cue with side english physically curves the cue ball (massé swerve)', () => {
    const start = [resting(CUE_BALL_ID, 0.5, 0.635)]
    const rightMasse = simulateShot(start, {
      dirX: 1,
      dirY: 0,
      speed: 1.5,
      side: 0.5,
      vertical: 0,
      elevation: 38,
    })
    const leftMasse = simulateShot(start, {
      dirX: 1,
      dirY: 0,
      speed: 1.5,
      side: -0.5,
      vertical: 0,
      elevation: 38,
    })
    expect(rightMasse.final[0].y).toBeLessThan(0.6)
    expect(leftMasse.final[0].y).toBeGreaterThan(0.67)
  })

  test('analyzeCueClearance requires cue elevation and mechanical bridge when obstructed', () => {
    const blocked = [resting(CUE_BALL_ID, 0.8, 0.6), resting(4, 0.66, 0.6)]
    const clearance = analyzeCueClearance(blocked, { x: 1, y: 0 })
    expect(clearance.blockingBallId).toBe(4)
    expect(clearance.minElevation).toBeGreaterThanOrEqual(15)
    expect(clearance.bridgeActive).toBe(true)

    const nearRail = [resting(CUE_BALL_ID, 0.05, 0.6)]
    const railClearance = analyzeCueClearance(nearRail, { x: 1, y: 0 })
    expect(railClearance.nearRail).toBe(true)
    expect(railClearance.minElevation).toBeGreaterThanOrEqual(8)
  })

  test('3D first-person camera projects cue ball in front and unprojects felt points accurately', () => {
    const cue = { x: 0.635, y: 0.635 }
    const aim = { x: 1, y: 0 }
    const camera = createTableCamera('3d-eye', cue, aim, 0, false)
    const target = { x: 1.5, y: 0.7 }
    const screen = project3D(camera, { ...target, z: 0 })
    expect(screen).not.toBeNull()
    const roundTrip = screen ? screenToFelt3D(camera, screen.x, screen.y) : null
    expect(roundTrip?.x).toBeCloseTo(target.x, 3)
    expect(roundTrip?.y).toBeCloseTo(target.y, 3)
    expect(isOnCueBallHandle(cue, { x: 0.65, y: 0.64 })).toBe(true)
    expect(horizontalPanDelta(10, true)).toBeCloseTo(
      horizontalPanDelta(10, false) * (0.0006 / 0.0028),
      6,
    )
  })
})

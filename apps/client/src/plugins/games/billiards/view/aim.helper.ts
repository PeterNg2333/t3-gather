import type { BallState, PathPoint } from '@/plugins/games/billiards/model/billiards.types.ts'
import { CUE_BALL_ID } from '@/plugins/games/billiards/model/constants.ts'
import { POCKETS } from '@/plugins/games/billiards/model/table.helper.ts'
import { AIM_TUNING, POWER } from './render.constants.ts'

const normalizeAngle = (radians: number): number => {
  let angle = radians
  while (angle > Math.PI) angle -= Math.PI * 2
  while (angle < -Math.PI) angle += Math.PI * 2
  return angle
}

const rotateAim = (aim: PathPoint, radians: number): PathPoint => {
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  const x = aim.x * cos - aim.y * sin
  const y = aim.x * sin + aim.y * cos
  const length = Math.hypot(x, y)
  return length > 1e-6 ? { x: x / length, y: y / length } : { x: 1, y: 0 }
}

const aimTowardPoint = (cue: PathPoint, target: PathPoint): PathPoint | null => {
  const dx = target.x - cue.x
  const dy = target.y - cue.y
  const length = Math.hypot(dx, dy)
  return length > 1e-4 ? { x: dx / length, y: dy / length } : null
}

const angleFromCue = (cue: PathPoint, point: PathPoint): number | null => {
  const dx = point.x - cue.x
  const dy = point.y - cue.y
  if (Math.hypot(dx, dy) < AIM_TUNING.cueDeadzoneMeters) return null
  return Math.atan2(dy, dx)
}

const orbitalRotationDelta = (
  previousAngle: number | null,
  nextAngle: number | null,
  fineMode: boolean,
): number => {
  if (previousAngle === null || nextAngle === null) return 0
  const raw = normalizeAngle(nextAngle - previousAngle)
  const scale = fineMode ? AIM_TUNING.fineScale : 1
  return raw * scale
}

const projectionAlongAim = (cue: PathPoint, aim: PathPoint, point: PathPoint): number =>
  (point.x - cue.x) * aim.x + (point.y - cue.y) * aim.y

const isOnCueStick = (cue: PathPoint, aim: PathPoint, point: PathPoint): boolean => {
  const dx = point.x - cue.x
  const dy = point.y - cue.y
  const along = dx * aim.x + dy * aim.y
  const perp = Math.abs(dx * -aim.y + dy * aim.x)
  return (
    along <= -AIM_TUNING.cueGrabMinBack &&
    along >= -AIM_TUNING.cueGrabMaxBack &&
    perp <= AIM_TUNING.cueGrabHalfWidth
  )
}

const pullPercentFromAxis = (startAlong: number, currentAlong: number): number => {
  const pulled = Math.max(0, startAlong - currentAlong)
  return Math.min(POWER.maxPercent, Math.round((pulled / POWER.maxPullMeters) * POWER.maxPercent))
}

const isOnCueBallHandle = (cue: PathPoint, point: PathPoint): boolean =>
  Math.hypot(point.x - cue.x, point.y - cue.y) <= AIM_TUNING.cueBallHandleRadius

const horizontalPanDelta = (deltaPx: number, fineMode: boolean): number => {
  const rate = fineMode ? AIM_TUNING.finePanRadiansPerPx : AIM_TUNING.panRadiansPerPx
  return -deltaPx * rate
}

const isOutsideCueDeadzone = (cue: PathPoint, point: PathPoint): boolean =>
  Math.hypot(point.x - cue.x, point.y - cue.y) >= AIM_TUNING.cueDeadzoneMeters

const findTappedBall = (balls: readonly BallState[], point: PathPoint): BallState | null => {
  let closest: BallState | null = null
  let best = AIM_TUNING.tapBallRadius
  for (const ball of balls) {
    if (ball.pocketed || ball.id === CUE_BALL_ID) continue
    const distance = Math.hypot(ball.x - point.x, ball.y - point.y)
    if (distance <= best) {
      best = distance
      closest = ball
    }
  }
  return closest
}

const findTappedPocket = (point: PathPoint): number | null => {
  let bestId: number | null = null
  let best = AIM_TUNING.tapPocketRadius
  for (const pocket of POCKETS) {
    const distance = Math.hypot(pocket.x - point.x, pocket.y - point.y)
    if (distance <= best) {
      best = distance
      bestId = pocket.id
    }
  }
  return bestId
}

export {
  aimTowardPoint,
  angleFromCue,
  findTappedBall,
  findTappedPocket,
  horizontalPanDelta,
  isOnCueBallHandle,
  isOnCueStick,
  isOutsideCueDeadzone,
  normalizeAngle,
  orbitalRotationDelta,
  projectionAlongAim,
  pullPercentFromAxis,
  rotateAim,
}

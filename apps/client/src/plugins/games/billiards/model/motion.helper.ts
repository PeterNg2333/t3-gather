import type { BallState, PathPoint } from './billiards.types.ts'
import { BALL, FLIGHT, FRICTION, SIMULATION, TABLE } from './constants.ts'
import { pocketAt } from './table.helper.ts'

const R = BALL.radius
const SLIDE_DECEL = FRICTION.sliding * FRICTION.gravity
const ROLL_DECEL = FRICTION.rolling * FRICTION.gravity
const NAP_EXTRA_DECEL = FRICTION.napExtraRolling * FRICTION.gravity
const SLIP_DECEL = 3.5 * SLIDE_DECEL
const SLIDE_SPIN_RATE = (5 * SLIDE_DECEL) / (2 * R)
const SPIN_DECEL = (5 * FRICTION.spinning * FRICTION.gravity) / (2 * R)

const slipX = (ball: BallState): number => ball.vx - R * ball.wy
const slipY = (ball: BallState): number => ball.vy + R * ball.wx

const setRollingSpin = (ball: BallState): void => {
  ball.wx = -ball.vy / R
  ball.wy = ball.vx / R
}

const applyAirDrag = (ball: BallState, seconds: number): void => {
  const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy)
  if (speed <= SIMULATION.slipEpsilon) return
  const drop = FRICTION.airDrag * speed * speed * seconds
  if (drop >= speed) {
    ball.vx = 0
    ball.vy = 0
    return
  }
  const scale = (speed - drop) / speed
  ball.vx *= scale
  ball.vy *= scale
}

const slide = (ball: BallState, seconds: number, ux: number, uy: number): void => {
  ball.vx -= SLIDE_DECEL * ux * seconds
  ball.vy -= SLIDE_DECEL * uy * seconds
  ball.wx -= SLIDE_SPIN_RATE * uy * seconds
  ball.wy += SLIDE_SPIN_RATE * ux * seconds
}

const roll = (ball: BallState, seconds: number): void => {
  const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy)
  const napRatio = speed < FRICTION.napSpeedThreshold ? 1 - speed / FRICTION.napSpeedThreshold : 0
  const drop = (ROLL_DECEL + NAP_EXTRA_DECEL * napRatio) * seconds
  if (speed <= drop) {
    ball.vx = 0
    ball.vy = 0
  } else {
    const scale = (speed - drop) / speed
    ball.vx *= scale
    ball.vy *= scale
  }
  setRollingSpin(ball)
}

const decaySideSpin = (ball: BallState, seconds: number): void => {
  const drop = SPIN_DECEL * seconds
  if (Math.abs(ball.wz) <= drop) ball.wz = 0
  else ball.wz -= ball.wz > 0 ? drop : -drop
}

const applyFriction = (ball: BallState, seconds: number): void => {
  applyAirDrag(ball, seconds)
  const ux = slipX(ball)
  const uy = slipY(ball)
  const slip = Math.sqrt(ux * ux + uy * uy)
  if (slip <= SIMULATION.slipEpsilon) {
    roll(ball, seconds)
    return
  }
  const slideSeconds = slip / SLIP_DECEL
  if (slideSeconds >= seconds) {
    slide(ball, seconds, ux / slip, uy / slip)
    return
  }
  slide(ball, slideSeconds, ux / slip, uy / slip)
  setRollingSpin(ball)
  roll(ball, seconds - slideSeconds)
}

const settle = (ball: BallState): void => {
  const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy)
  const spin = Math.abs(ball.wx) + Math.abs(ball.wy) + Math.abs(ball.wz)
  if (speed >= SIMULATION.restSpeed || spin >= SIMULATION.restSpin) return
  ball.vx = 0
  ball.vy = 0
  ball.wx = 0
  ball.wy = 0
  ball.wz = 0
}

const isAirborne = (ball: BallState): boolean => ball.z !== 0 || ball.vz !== 0

const outsideBy = (ball: PathPoint): number =>
  Math.max(-ball.x, -ball.y, ball.x - TABLE.width, ball.y - TABLE.height)

const surfaceUnder = (ball: BallState): number => {
  const outside = outsideBy(ball)
  if (outside > FLIGHT.railWidth) return -Infinity
  if (outside > 0 && pocketAt(ball.x, ball.y)) return -Infinity
  return outside > -R / 2 && ball.z >= FLIGHT.railTop ? FLIGHT.railTop : 0
}

const gripOnLanding = (ball: BallState, impactSpeed: number): void => {
  const ux = slipX(ball)
  const uy = slipY(ball)
  const slip = Math.sqrt(ux * ux + uy * uy)
  if (slip <= SIMULATION.slipEpsilon) return
  const grip = FRICTION.sliding * (1 + FLIGHT.clothRestitution) * impactSpeed
  const change = Math.min(grip, (2 / 7) * slip)
  slide(ball, change / SLIDE_DECEL, ux / slip, uy / slip)
}

const fly = (ball: BallState, seconds: number): void => {
  const surface = surfaceUnder(ball)
  const startVz = ball.vz
  applyAirDrag(ball, seconds)
  ball.vz -= FRICTION.gravity * seconds
  ball.x += ball.vx * seconds
  ball.y += ball.vy * seconds
  ball.z += ((startVz + ball.vz) / 2) * seconds
  if (ball.z > surface || ball.vz >= 0) return
  const impactSpeed = -ball.vz
  ball.z = surface
  if (surface === 0) gripOnLanding(ball, impactSpeed)
  const rebound = impactSpeed * FLIGHT.clothRestitution
  ball.vz = rebound < FLIGHT.minBounceSpeed ? 0 : rebound
}

const isMoving = (ball: BallState): boolean =>
  !ball.pocketed &&
  (isAirborne(ball) ||
    ball.vx !== 0 ||
    ball.vy !== 0 ||
    ball.wx !== 0 ||
    ball.wy !== 0 ||
    ball.wz !== 0)

const advanceBall = (ball: BallState, seconds: number): void => {
  if (isAirborne(ball)) {
    fly(ball, seconds)
    return
  }
  const startVx = ball.vx
  const startVy = ball.vy
  applyFriction(ball, seconds)
  decaySideSpin(ball, seconds)
  ball.x += ((startVx + ball.vx) / 2) * seconds
  ball.y += ((startVy + ball.vy) / 2) * seconds
  settle(ball)
}

export { advanceBall, isAirborne, isMoving, outsideBy }

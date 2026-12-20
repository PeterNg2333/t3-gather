import type { BallState } from './billiards.types.ts'
import { BALL, FRICTION, SIMULATION } from './constants.ts'

const R = BALL.radius
const SLIDE_DECEL = FRICTION.sliding * FRICTION.gravity
const ROLL_DECEL = FRICTION.rolling * FRICTION.gravity
const SLIP_DECEL = 3.5 * SLIDE_DECEL
const SLIDE_SPIN_RATE = (5 * SLIDE_DECEL) / (2 * R)
const SPIN_DECEL = (5 * FRICTION.spinning * FRICTION.gravity) / (2 * R)

const slipX = (ball: BallState): number => ball.vx - R * ball.wy
const slipY = (ball: BallState): number => ball.vy + R * ball.wx

const setRollingSpin = (ball: BallState): void => {
  ball.wx = -ball.vy / R
  ball.wy = ball.vx / R
}

const slide = (ball: BallState, seconds: number, ux: number, uy: number): void => {
  ball.vx -= SLIDE_DECEL * ux * seconds
  ball.vy -= SLIDE_DECEL * uy * seconds
  ball.wx -= SLIDE_SPIN_RATE * uy * seconds
  ball.wy += SLIDE_SPIN_RATE * ux * seconds
}

const roll = (ball: BallState, seconds: number): void => {
  const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy)
  const drop = ROLL_DECEL * seconds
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

const isMoving = (ball: BallState): boolean =>
  !ball.pocketed &&
  (ball.vx !== 0 || ball.vy !== 0 || ball.wx !== 0 || ball.wy !== 0 || ball.wz !== 0)

const advanceBall = (ball: BallState, seconds: number): void => {
  const startVx = ball.vx
  const startVy = ball.vy
  applyFriction(ball, seconds)
  decaySideSpin(ball, seconds)
  ball.x += ((startVx + ball.vx) / 2) * seconds
  ball.y += ((startVy + ball.vy) / 2) * seconds
  settle(ball)
}

export { advanceBall, isMoving }

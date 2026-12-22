import type { BallState, Shot, ShotResult, SimEvent } from './billiards.types.ts'
import { collideBalls, collideCushion } from './collision.helper.ts'
import { BALL, COLLISION, CUE_BALL_ID, FLIGHT, SIMULATION, TABLE } from './constants.ts'
import { strikeCueBall } from './cue.helper.ts'
import { advanceBall, isAirborne, isMoving, outsideBy } from './motion.helper.ts'
import { cloneBalls } from './rack.helper.ts'
import { CUSHIONS, pocketAt } from './table.helper.ts'

const FRAME_STRIDE = 7
const RAIL_ZONE = BALL.radius * 3
const OFF_TABLE_POCKET = -1
const MAX_STEPS = Math.ceil(SIMULATION.maxSeconds / SIMULATION.stepSeconds)

interface SimulateOptions {
  recordFrames: boolean
  pocketScale?: number
}

const recordFrame = (balls: readonly BallState[]): Float32Array => {
  const frame = new Float32Array(balls.length * FRAME_STRIDE)
  balls.forEach((ball, index) => {
    const offset = index * FRAME_STRIDE
    frame[offset] = ball.x
    frame[offset + 1] = ball.y
    frame[offset + 2] = ball.wx
    frame[offset + 3] = ball.wy
    frame[offset + 4] = ball.wz
    frame[offset + 5] = ball.pocketed ? 1 : 0
    frame[offset + 6] = ball.z
  })
  return frame
}

const nearRail = (ball: BallState): boolean =>
  ball.x < RAIL_ZONE ||
  ball.y < RAIL_ZONE ||
  ball.x > TABLE.width - RAIL_ZONE ||
  ball.y > TABLE.height - RAIL_ZONE

const escaped = (ball: BallState): boolean =>
  outsideBy(ball) > FLIGHT.railWidth && (ball.z <= -FLIGHT.floorDrop || ball.z === 0)

const dropBall = (ball: BallState): void => {
  ball.pocketed = true
  ball.z = 0
  ball.vz = 0
  ball.vx = 0
  ball.vy = 0
  ball.wx = 0
  ball.wy = 0
  ball.wz = 0
}

const resolvePairs = (balls: BallState[], step: number, events: SimEvent[]): void => {
  for (let pass = 0; pass < COLLISION.maxPairPasses; pass += 1) {
    let collided = false
    for (let i = 0; i < balls.length; i += 1) {
      const a = balls[i]
      if (a.pocketed) continue
      for (let j = i + 1; j < balls.length; j += 1) {
        const b = balls[j]
        if (b.pocketed || (!isMoving(a) && !isMoving(b))) continue
        const contact = collideBalls(a, b, SIMULATION.stepSeconds)
        if (!contact) continue
        collided = true
        events.push({ kind: 'ball', step, a: a.id, b: b.id, ...contact })
      }
    }
    if (!collided) return
  }
}

const resolveRails = (
  ball: BallState,
  step: number,
  events: SimEvent[],
  pocketScale: number,
): void => {
  if (!nearRail(ball)) return
  let hit = false
  for (const cushion of CUSHIONS) {
    if (collideCushion(ball, cushion)) hit = true
  }
  if (hit) events.push({ kind: 'cushion', step, ball: ball.id })
  const pocket =
    ball.z < FLIGHT.railTop ? pocketAt(ball.x, ball.y, isAirborne(ball) ? 1 : pocketScale) : null
  if (pocket) {
    dropBall(ball)
    events.push({ kind: 'pocket', step, ball: ball.id, pocket: pocket.id })
  } else if (escaped(ball)) {
    dropBall(ball)
    events.push({ kind: 'pocket', step, ball: ball.id, pocket: OFF_TABLE_POCKET })
  }
}

const stepTable = (
  balls: BallState[],
  step: number,
  events: SimEvent[],
  pocketScale: number,
): boolean => {
  let moving = false
  for (const ball of balls) {
    if (!isMoving(ball)) continue
    advanceBall(ball, SIMULATION.stepSeconds)
    moving = true
  }
  if (!moving) return false
  resolvePairs(balls, step, events)
  for (const ball of balls) {
    if (!ball.pocketed) resolveRails(ball, step, events, pocketScale)
  }
  return true
}

const runTable = (balls: BallState[], options: SimulateOptions): ShotResult => {
  const events: SimEvent[] = []
  const frames: Float32Array[] = options.recordFrames ? [recordFrame(balls)] : []
  const pocketScale = options.pocketScale ?? 1
  let step = 0
  while (step < MAX_STEPS && stepTable(balls, step, events, pocketScale)) {
    step += 1
    if (options.recordFrames && step % SIMULATION.stepsPerFrame === 0) {
      frames.push(recordFrame(balls))
    }
  }
  if (options.recordFrames) frames.push(recordFrame(balls))
  return { final: balls, events, frames, steps: step }
}

const simulateShot = (
  start: readonly BallState[],
  shot: Shot,
  options: SimulateOptions = { recordFrames: true },
): ShotResult => {
  const balls = cloneBalls(start)
  const cue = balls.find((ball) => ball.id === CUE_BALL_ID)
  if (cue && !cue.pocketed) strikeCueBall(cue, shot)
  return runTable(balls, options)
}

export { FRAME_STRIDE, OFF_TABLE_POCKET, simulateShot }
export type { SimulateOptions }

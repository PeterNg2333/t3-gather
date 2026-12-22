import type { BallState, CueClearance, PathPoint } from './billiards.types.ts'
import { BALL, CUE, CUE_BALL_ID, OBSTRUCTION, TABLE } from './constants.ts'

const RAD_TO_DEG = 180 / Math.PI

const rayDistanceToRail = (cue: PathPoint, backX: number, backY: number): number => {
  let nearest = Infinity
  if (backX < -1e-6) nearest = Math.min(nearest, cue.x / -backX)
  else if (backX > 1e-6) nearest = Math.min(nearest, (TABLE.width - cue.x) / backX)
  if (backY < -1e-6) nearest = Math.min(nearest, cue.y / -backY)
  else if (backY > 1e-6) nearest = Math.min(nearest, (TABLE.height - cue.y) / backY)
  return nearest
}

const findBlockingBall = (
  balls: readonly BallState[],
  cue: PathPoint,
  backX: number,
  backY: number,
): { id: number; elevation: number } | null => {
  const rightX = -backY
  const rightY = backX
  const lateralLimit = BALL.radius * OBSTRUCTION.ballLateralFactor
  let worst: { id: number; elevation: number } | null = null
  for (const ball of balls) {
    if (ball.pocketed || ball.id === CUE_BALL_ID) continue
    const dx = ball.x - cue.x
    const dy = ball.y - cue.y
    const along = dx * backX + dy * backY
    if (along <= 0 || along >= OBSTRUCTION.ballCheckDistance) continue
    const perp = Math.abs(dx * rightX + dy * rightY)
    if (perp >= lateralLimit) continue
    const run = Math.max(BALL.radius * 1.4, along - BALL.radius * 0.6)
    const raw = Math.ceil(Math.atan2(BALL.radius * 2, run) * RAD_TO_DEG)
    const elevation = Math.min(CUE.maxElevationDeg, Math.max(6, raw))
    if (!worst || elevation > worst.elevation) worst = { id: ball.id, elevation }
  }
  return worst
}

const railElevationFor = (railDist: number): number => {
  if (railDist >= OBSTRUCTION.railClearanceMeters) return 0
  const ratio = 1 - Math.max(0, railDist) / OBSTRUCTION.railClearanceMeters
  return Math.min(
    OBSTRUCTION.maxRailElevation,
    Math.round(
      OBSTRUCTION.minRailElevation +
        ratio * (OBSTRUCTION.maxRailElevation - OBSTRUCTION.minRailElevation),
    ),
  )
}

const clearanceReason = (
  blockingBallId: number | null,
  nearRail: boolean,
  bridgeActive: boolean,
  minElevation: number,
): string | null => {
  if (blockingBallId !== null) {
    return `Bridging over #${blockingBallId} (min ${minElevation}°)`
  }
  if (nearRail) return `Cue near cushion (min ${minElevation}°)`
  if (bridgeActive) return 'Long reach · mechanical bridge active'
  return null
}

const analyzeCueClearance = (balls: readonly BallState[], aim: PathPoint): CueClearance => {
  const cue = balls.find((ball) => ball.id === CUE_BALL_ID && !ball.pocketed)
  if (!cue) {
    return {
      minElevation: 0,
      blockingBallId: null,
      nearRail: false,
      bridgeActive: false,
      reason: null,
    }
  }
  const backX = -aim.x
  const backY = -aim.y
  const blocker = findBlockingBall(balls, cue, backX, backY)
  const railDist = rayDistanceToRail(cue, backX, backY)
  const railLift = railElevationFor(railDist)
  const minElevation = Math.max(blocker?.elevation ?? 0, railLift)
  const nearestWall = Math.min(cue.x, TABLE.width - cue.x, cue.y, TABLE.height - cue.y)
  const longReach =
    nearestWall > OBSTRUCTION.bridgeReachMeters && railDist > OBSTRUCTION.bridgeBackRailMeters
  const bridgeActive = blocker !== null || longReach
  const nearRail = railLift > 0
  return {
    minElevation,
    blockingBallId: blocker?.id ?? null,
    nearRail,
    bridgeActive,
    reason: clearanceReason(blocker?.id ?? null, nearRail, bridgeActive, minElevation),
  }
}

export { analyzeCueClearance }

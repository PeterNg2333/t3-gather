import type { BallState } from './billiards.types.ts'
import { BALL, CUE_BALL_ID, RACK, TABLE } from './constants.ts'

const EIGHT_BALL_ROWS: readonly (readonly number[])[] = [
  [1],
  [9, 2],
  [10, 8, 3],
  [11, 4, 12, 5],
  [6, 13, 14, 7, 15],
]

const HALF_ROOT_THREE = Math.sqrt(3) / 2

const restingBall = (id: number, x: number, y: number): BallState => ({
  id,
  x,
  y,
  vx: 0,
  vy: 0,
  wx: 0,
  wy: 0,
  wz: 0,
  pocketed: false,
})

const headSpot = (): { x: number; y: number } => ({
  x: TABLE.width * RACK.headStringRatio,
  y: TABLE.height / 2,
})

const rackEightBall = (): BallState[] => {
  const pitch = 2 * BALL.radius + RACK.gap
  const apexX = TABLE.width * RACK.footSpotRatio
  const centerY = TABLE.height / 2
  const spot = headSpot()
  const balls = [restingBall(CUE_BALL_ID, spot.x, spot.y)]
  EIGHT_BALL_ROWS.forEach((row, rowIndex) => {
    const x = apexX + rowIndex * pitch * HALF_ROOT_THREE
    row.forEach((id, slot) => {
      const y = centerY + (slot - (row.length - 1) / 2) * pitch
      balls.push(restingBall(id, x, y))
    })
  })
  return balls.sort((left, right) => left.id - right.id)
}

const cloneBalls = (balls: readonly BallState[]): BallState[] => balls.map((ball) => ({ ...ball }))

const canPlaceBall = (
  balls: readonly BallState[],
  x: number,
  y: number,
  placedId: number,
): boolean => {
  const r = BALL.radius
  if (x < r || y < r || x > TABLE.width - r || y > TABLE.height - r) return false
  return balls.every((ball) => {
    if (ball.pocketed || ball.id === placedId) return true
    const dx = ball.x - x
    const dy = ball.y - y
    return dx * dx + dy * dy >= 4 * r * r
  })
}

const canPlaceCueBall = (balls: readonly BallState[], x: number, y: number): boolean =>
  canPlaceBall(balls, x, y, CUE_BALL_ID)

const placeCueBall = (balls: readonly BallState[], x: number, y: number): BallState[] =>
  balls.map((ball) => (ball.id === CUE_BALL_ID ? restingBall(CUE_BALL_ID, x, y) : { ...ball }))

const spotBall = (balls: readonly BallState[], id: number): BallState[] => {
  const apexX = TABLE.width * RACK.footSpotRatio
  const centerY = TABLE.height / 2
  let x = apexX
  while (!canPlaceBall(balls, x, centerY, id) && x < TABLE.width - BALL.radius) {
    x += BALL.radius
  }
  return balls.map((ball) => (ball.id === id ? restingBall(id, x, centerY) : { ...ball }))
}

export { canPlaceCueBall, cloneBalls, headSpot, placeCueBall, rackEightBall, spotBall }

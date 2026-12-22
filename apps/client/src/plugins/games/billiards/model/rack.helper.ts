import type { BallState, CompactBall, FoulZone, GameVariant } from './billiards.types.ts'
import {
  BALL,
  CUE_BALL_ID,
  EIGHT_BALL_ID,
  NINE_BALL_ID,
  RACK,
  SIX_BALL_ID,
  TABLE,
} from './constants.ts'

const EIGHT_BALL_ROWS: readonly (readonly number[])[] = [
  [1],
  [9, 2],
  [10, 8, 3],
  [11, 4, 12, 5],
  [6, 13, 14, 7, 15],
]

const NINE_BALL_ROWS: readonly (readonly number[])[] = [[1], [2, 3], [4, 9, 5], [6, 7], [8]]

const SIX_BALL_ROWS: readonly (readonly number[])[] = [[1], [2, 3], [4, 6, 5]]

const HALF_ROOT_THREE = Math.sqrt(3) / 2

const restingBall = (id: number, x: number, y: number, pocketed = false): BallState => ({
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

const headSpot = (): { x: number; y: number } => ({
  x: TABLE.width * RACK.headStringRatio,
  y: TABLE.height / 2,
})

const headStringX = (): number => TABLE.width * RACK.headStringRatio

const rackRows = (rows: readonly (readonly number[])[]): BallState[] => {
  const pitch = 2 * BALL.radius + RACK.gap
  const apexX = TABLE.width * RACK.footSpotRatio
  const centerY = TABLE.height / 2
  const spot = headSpot()
  const balls = [restingBall(CUE_BALL_ID, spot.x, spot.y)]
  rows.forEach((row, rowIndex) => {
    const x = apexX + rowIndex * pitch * HALF_ROOT_THREE
    row.forEach((id, slot) => {
      const y = centerY + (slot - (row.length - 1) / 2) * pitch
      balls.push(restingBall(id, x, y))
    })
  })
  return balls.sort((left, right) => left.id - right.id)
}

const rackEightBall = (): BallState[] => rackRows(EIGHT_BALL_ROWS)
const rackNineBall = (): BallState[] => rackRows(NINE_BALL_ROWS)
const rackSixBall = (): BallState[] => rackRows(SIX_BALL_ROWS)

const rackForVariant = (variant: GameVariant): BallState[] => {
  if (variant === '9-ball') return rackNineBall()
  if (variant === '6-ball') return rackSixBall()
  return rackEightBall()
}

const moneyBallOf = (variant: GameVariant): number => {
  if (variant === '9-ball') return NINE_BALL_ID
  if (variant === '6-ball') return SIX_BALL_ID
  return EIGHT_BALL_ID
}

const cloneBalls = (balls: readonly BallState[]): BallState[] => balls.map((ball) => ({ ...ball }))

const toCompactBalls = (balls: readonly BallState[]): CompactBall[] =>
  balls.map(({ id, x, y, pocketed }) => ({ id, x, y, pocketed }))

const fromCompactBalls = (balls: readonly CompactBall[]): BallState[] =>
  balls.map(({ id, x, y, pocketed }) => restingBall(id, x, y, pocketed))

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

const canPlaceCueBallInZone = (
  balls: readonly BallState[],
  x: number,
  y: number,
  zone: FoulZone,
): boolean => {
  if (zone === 'kitchen' && x > headStringX()) return false
  return canPlaceCueBall(balls, x, y)
}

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

export {
  canPlaceCueBall,
  canPlaceCueBallInZone,
  cloneBalls,
  fromCompactBalls,
  headSpot,
  headStringX,
  moneyBallOf,
  placeCueBall,
  rackEightBall,
  rackForVariant,
  rackNineBall,
  rackSixBall,
  spotBall,
  toCompactBalls,
}

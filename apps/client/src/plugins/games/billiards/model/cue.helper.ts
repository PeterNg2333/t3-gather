import type { BallState, Shot } from './billiards.types.ts'
import { BALL, CUE } from './constants.ts'

const R = BALL.radius
const INERTIA = 0.4 * BALL.mass * R * R

const clampTip = (side: number, vertical: number): [number, number] => {
  const length = Math.sqrt(side * side + vertical * vertical)
  if (length <= CUE.maxTipOffset) return [side, vertical]
  const scale = CUE.maxTipOffset / length
  return [side * scale, vertical * scale]
}

const unitDirection = (shot: Shot): [number, number] => {
  const length = Math.sqrt(shot.dirX * shot.dirX + shot.dirY * shot.dirY)
  if (length === 0) return [1, 0]
  return [shot.dirX / length, shot.dirY / length]
}

const strikeCueBall = (ball: BallState, shot: Shot): void => {
  const [dx, dy] = unitDirection(shot)
  const [side, vertical] = clampTip(shot.side, shot.vertical)
  const a = side * R
  const b = vertical * R
  const speed = Math.min(CUE.maxSpeed, Math.max(0, shot.speed))
  const inverseMass = 1 / CUE.mass + 1 / BALL.mass + (a * a + b * b) / INERTIA
  const impulse = ((1 + CUE.tipRestitution) * speed) / inverseMass
  const rightX = dy
  const rightY = -dx
  const squirtX = dx - CUE.squirtPerOffset * side * rightX
  const squirtY = dy - CUE.squirtPerOffset * side * rightY
  const squirtLength = Math.sqrt(squirtX * squirtX + squirtY * squirtY)
  const ballSpeed = impulse / BALL.mass
  ball.vx = (squirtX / squirtLength) * ballSpeed
  ball.vy = (squirtY / squirtLength) * ballSpeed
  const spin = impulse / INERTIA
  ball.wx = -dy * b * spin
  ball.wy = dx * b * spin
  ball.wz = a * spin
}

export { clampTip, strikeCueBall }

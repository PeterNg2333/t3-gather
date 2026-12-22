import type { BallState, Shot } from './billiards.types.ts'
import { BALL, CUE, FLIGHT, FRICTION } from './constants.ts'

const R = BALL.radius
const INERTIA = 0.4 * BALL.mass * R * R
const DEG_TO_RAD = Math.PI / 180

const clampTip = (side: number, vertical: number): [number, number] => {
  const length = Math.sqrt(side * side + vertical * vertical)
  if (length <= CUE.maxTipOffset) return [side, vertical]
  const scale = CUE.maxTipOffset / length
  return [side * scale, vertical * scale]
}

const clampElevation = (elevation: number | undefined): number => {
  if (elevation === undefined || !Number.isFinite(elevation)) return 0
  return Math.min(CUE.maxElevationDeg, Math.max(0, elevation))
}

const unitDirection = (shot: Shot): [number, number] => {
  const length = Math.sqrt(shot.dirX * shot.dirX + shot.dirY * shot.dirY)
  if (length === 0) return [1, 0]
  return [shot.dirX / length, shot.dirY / length]
}

const strikeImpulse = (shot: Shot, side: number, vertical: number): number => {
  const speed = Math.min(CUE.maxSpeed, Math.max(0, shot.speed))
  const offsetSquared = (side * side + vertical * vertical) * R * R
  const inverseMass = 1 / CUE.mass + 1 / BALL.mass + offsetSquared / INERTIA
  return ((1 + CUE.tipRestitution) * speed) / inverseMass
}

const launchSpeed = (impulse: number, sinE: number): number => {
  const rebound = (FLIGHT.clothRestitution * impulse * sinE) / BALL.mass
  return rebound < FLIGHT.minBounceSpeed ? 0 : rebound
}

const jumpHeight = (shot: Shot): number => {
  const [side, vertical] = clampTip(shot.side, shot.vertical)
  const sinE = Math.sin(clampElevation(shot.elevation) * DEG_TO_RAD)
  const up = launchSpeed(strikeImpulse(shot, side, vertical), sinE)
  return (up * up) / (2 * FRICTION.gravity)
}

const strikeCueBall = (ball: BallState, shot: Shot): void => {
  const [dx, dy] = unitDirection(shot)
  const [side, vertical] = clampTip(shot.side, shot.vertical)
  const elevationRad = clampElevation(shot.elevation) * DEG_TO_RAD
  const cosE = Math.cos(elevationRad)
  const sinE = Math.sin(elevationRad)
  const a = side * R
  const b = vertical * R
  const impulse = strikeImpulse(shot, side, vertical)
  const rightX = dy
  const rightY = -dx
  const squirtX = dx - CUE.squirtPerOffset * side * rightX
  const squirtY = dy - CUE.squirtPerOffset * side * rightY
  const squirtLength = Math.sqrt(squirtX * squirtX + squirtY * squirtY)
  const ballSpeed = (impulse * cosE) / BALL.mass
  ball.vx = (squirtX / squirtLength) * ballSpeed
  ball.vy = (squirtY / squirtLength) * ballSpeed
  ball.vz = launchSpeed(impulse, sinE)
  const spin = impulse / INERTIA
  const swerveSpin = a * sinE * spin
  ball.wx = -dy * b * cosE * spin + dx * swerveSpin
  ball.wy = dx * b * cosE * spin + dy * swerveSpin
  ball.wz = a * cosE * spin
}

export { clampElevation, clampTip, jumpHeight, strikeCueBall }

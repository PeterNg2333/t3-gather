import type { BallState, Segment } from './billiards.types.ts'
import { BALL, COLLISION, FLIGHT } from './constants.ts'
import { isAirborne } from './motion.helper.ts'

const R = BALL.radius
const DIAMETER_SQUARED = 4 * R * R
const INERTIA = 0.4 * BALL.mass * R * R
const SPIN_PER_IMPULSE = R / INERTIA
const TANGENT_STOP_MASS = BALL.mass / 7
const CUSHION_SIN = COLLISION.cushionContactSin
const CUSHION_COS = Math.sqrt(1 - CUSHION_SIN * CUSHION_SIN)
const CUSHION_SLIP_MASS = (2 * BALL.mass) / 7

const expNegative = (value: number): number =>
  1 / (1 + value + (value * value) / 2 + (value * value * value) / 6)

const ballThrowFriction = (slipSpeed: number): number =>
  COLLISION.throwFrictionMin +
  COLLISION.throwFrictionRange * expNegative(COLLISION.throwFrictionDecay * slipSpeed)

const rewindToContact = (a: BallState, b: BallState, maxSeconds: number): number => {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const rvx = a.vx - b.vx
  const rvy = a.vy - b.vy
  const speedSquared = rvx * rvx + rvy * rvy
  if (speedSquared === 0) return 0
  const along = dx * rvx + dy * rvy
  const gap = dx * dx + dy * dy - DIAMETER_SQUARED
  const root = Math.sqrt(Math.max(0, along * along - speedSquared * gap))
  const seconds = Math.min(maxSeconds, Math.max(0, (root - along) / speedSquared))
  a.x -= a.vx * seconds
  a.y -= a.vy * seconds
  b.x -= b.vx * seconds
  b.y -= b.vy * seconds
  return seconds
}

const applyBallImpulse = (a: BallState, b: BallState, nx: number, ny: number, vn: number) => {
  const spinZ = a.wz + b.wz
  const tx = a.vx - b.vx - R * ny * spinZ - vn * nx
  const ty = a.vy - b.vy + R * nx * spinZ - vn * ny
  const tz = R * ((a.wx + b.wx) * ny - (a.wy + b.wy) * nx)
  const slip = Math.sqrt(tx * tx + ty * ty + tz * tz)
  const normalImpulse = ((1 + COLLISION.ballRestitution) / 2) * BALL.mass * vn
  const frictionImpulse = Math.min(
    ballThrowFriction(slip) * normalImpulse,
    TANGENT_STOP_MASS * slip,
  )
  const scale = slip === 0 ? 0 : frictionImpulse / slip
  const jx = normalImpulse * nx + scale * tx
  const jy = normalImpulse * ny + scale * ty
  a.vx -= jx / BALL.mass
  a.vy -= jy / BALL.mass
  b.vx += jx / BALL.mass
  b.vy += jy / BALL.mass
  const spin = scale * SPIN_PER_IMPULSE
  const dwx = -spin * ny * tz
  const dwy = spin * nx * tz
  const dwz = -spin * (nx * ty - ny * tx)
  a.wx += dwx
  a.wy += dwy
  a.wz += dwz
  b.wx += dwx
  b.wy += dwy
  b.wz += dwz
}

interface BallContact {
  ax: number
  ay: number
  bx: number
  by: number
}

const collideInAir = (a: BallState, b: BallState): BallContact | null => {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const dz = b.z - a.z
  const distanceSquared = dx * dx + dy * dy + dz * dz
  if (distanceSquared >= DIAMETER_SQUARED || distanceSquared === 0) return null
  const closing = (a.vx - b.vx) * dx + (a.vy - b.vy) * dy + (a.vz - b.vz) * dz
  if (closing <= 0) return null
  const push = (((1 + COLLISION.ballRestitution) / 2) * closing) / distanceSquared
  a.vx -= push * dx
  a.vy -= push * dy
  a.vz -= push * dz
  b.vx += push * dx
  b.vy += push * dy
  b.vz += push * dz
  return { ax: a.x, ay: a.y, bx: b.x, by: b.y }
}

const collideBalls = (a: BallState, b: BallState, stepSeconds: number): BallContact | null => {
  if (isAirborne(a) || isAirborne(b)) return collideInAir(a, b)
  const dx = b.x - a.x
  const dy = b.y - a.y
  if (dx * dx + dy * dy >= DIAMETER_SQUARED) return null
  if ((a.vx - b.vx) * dx + (a.vy - b.vy) * dy <= 0) return null
  const rewound = rewindToContact(a, b, stepSeconds)
  const contact = { ax: a.x, ay: a.y, bx: b.x, by: b.y }
  const cx = b.x - a.x
  const cy = b.y - a.y
  const distance = Math.sqrt(cx * cx + cy * cy)
  const nx = cx / distance
  const ny = cy / distance
  const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
  if (vn > 0) applyBallImpulse(a, b, nx, ny, vn)
  a.x += a.vx * rewound
  a.y += a.vy * rewound
  b.x += b.vx * rewound
  b.y += b.vy * rewound
  return vn > 0 ? contact : null
}

const closestOnSegment = (segment: Segment, x: number, y: number): [number, number] => {
  const sx = segment.bx - segment.ax
  const sy = segment.by - segment.ay
  const lengthSquared = sx * sx + sy * sy
  const raw = ((x - segment.ax) * sx + (y - segment.ay) * sy) / lengthSquared
  const t = Math.min(1, Math.max(0, raw))
  return [segment.ax + sx * t, segment.ay + sy * t]
}

const cushionImpulse = (sx: number, sy: number, compression: number) => {
  const slip = Math.sqrt(sx * sx + sy * sy)
  const stickImpulse = slip / (1 / CUSHION_SLIP_MASS)
  const friction = COLLISION.cushionFriction * compression
  if (stickImpulse <= friction || slip === 0) {
    const tangent = sx * CUSHION_SLIP_MASS
    return {
      px: -tangent * CUSHION_SIN - compression * CUSHION_COS,
      py: sy * CUSHION_SLIP_MASS,
      pz: tangent * CUSHION_COS - compression * CUSHION_SIN,
    }
  }
  const tangent = (friction * sx) / slip
  return {
    px: -tangent * CUSHION_SIN - compression * CUSHION_COS,
    py: (friction * sy) / slip,
    pz: tangent * CUSHION_COS - compression * CUSHION_SIN,
  }
}

const applyCushionImpulse = (ball: BallState, nx: number, ny: number): void => {
  const xx = -nx
  const xy = -ny
  const yx = ny
  const yy = -nx
  const vX = ball.vx * xx + ball.vy * xy
  const vY = ball.vx * yx + ball.vy * yy
  const wX = ball.wx * xx + ball.wy * xy
  const wY = ball.wx * yx + ball.wy * yy
  const sx = vX * CUSHION_SIN + R * wY
  const sy = -vY - R * ball.wz * CUSHION_COS + R * wX * CUSHION_SIN
  const compression = (1 + COLLISION.cushionRestitution) * vX * CUSHION_COS * BALL.mass
  const { px, py, pz } = cushionImpulse(sx, sy, compression)
  const nextVX = vX + px / BALL.mass
  const nextVY = vY + py / BALL.mass
  const nextWX = wX - (R / INERTIA) * py * CUSHION_SIN
  const nextWY = wY + (R / INERTIA) * (px * CUSHION_SIN - pz * CUSHION_COS)
  ball.wz += (R / INERTIA) * py * CUSHION_COS
  ball.vx = nextVX * xx + nextVY * yx
  ball.vy = nextVX * xy + nextVY * yy
  ball.wx = nextWX * xx + nextWY * yx
  ball.wy = nextWX * xy + nextWY * yy
}

const collideCushion = (ball: BallState, segment: Segment): boolean => {
  if (ball.z >= FLIGHT.railTop) return false
  const [cx, cy] = closestOnSegment(segment, ball.x, ball.y)
  const dx = ball.x - cx
  const dy = ball.y - cy
  const distanceSquared = dx * dx + dy * dy
  if (distanceSquared >= R * R || distanceSquared === 0) return false
  const distance = Math.sqrt(distanceSquared)
  const nx = dx / distance
  const ny = dy / distance
  ball.x = cx + nx * R
  ball.y = cy + ny * R
  if (ball.vx * nx + ball.vy * ny >= 0) return false
  applyCushionImpulse(ball, nx, ny)
  return true
}

export { collideBalls, collideCushion }

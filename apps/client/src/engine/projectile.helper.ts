import { PROJECTILE_RULES } from '@/shared/constants.ts'
import type { ProjectileKind } from '@/shared/types.ts'
import type { ProjectileLaunch } from './types.ts'

const FLIGHT_CONFIG = {
  maxSubstepTiles: 0.25,
  msPerSecond: 1000,
  rangeEpsilon: 1e-9,
} as const

interface ProjectileTarget {
  id: string
  x: number
  y: number
}

interface ProjectileFlight {
  readonly ownerId: string
  readonly kind: ProjectileKind
  readonly dirX: number
  readonly dirY: number
  x: number
  y: number
  traveled: number
}

interface FlightBlocker {
  isWalkable(x: number, y: number): boolean
}

type FlightOutcome =
  | { status: 'flying' }
  | { status: 'blocked' }
  | { status: 'spent' }
  | { status: 'hit'; entityId: string }

const launchProjectile = (launch: ProjectileLaunch): ProjectileFlight => {
  const radians = (launch.angleDeg * Math.PI) / 180
  return {
    ownerId: launch.ownerId,
    kind: launch.kind,
    dirX: Math.cos(radians),
    dirY: Math.sin(radians),
    x: launch.x,
    y: launch.y,
    traveled: 0,
  }
}

const advanceProjectile = (
  flight: ProjectileFlight,
  deltaMs: number,
  blocker: FlightBlocker,
  targets: readonly ProjectileTarget[],
): FlightOutcome => {
  const remainingTiles = Math.max(0, PROJECTILE_RULES.rangeTiles - flight.traveled)
  const distance = Math.min(
    (Math.max(0, deltaMs) / FLIGHT_CONFIG.msPerSecond) * PROJECTILE_RULES.speedTilesPerSec,
    remainingTiles,
  )
  const substeps = Math.max(1, Math.ceil(distance / FLIGHT_CONFIG.maxSubstepTiles))
  const stepTiles = distance / substeps
  const maxHitDistanceSquared = PROJECTILE_RULES.hitRadiusTiles ** 2
  const distanceSquared = (target: ProjectileTarget): number =>
    (target.x - flight.x) ** 2 + (target.y - flight.y) ** 2

  for (let index = 0; index < substeps; index += 1) {
    const nextX = flight.x + flight.dirX * stepTiles
    const nextY = flight.y + flight.dirY * stepTiles
    if (!blocker.isWalkable(Math.round(nextX), Math.round(nextY))) {
      return { status: 'blocked' }
    }

    flight.x = nextX
    flight.y = nextY
    flight.traveled += stepTiles

    const target = targets.reduce<ProjectileTarget | null>((nearest, candidate) => {
      const candidateDistance = distanceSquared(candidate)
      const isInReach =
        candidate.id !== flight.ownerId && candidateDistance <= maxHitDistanceSquared
      return isInReach && (nearest === null || candidateDistance < distanceSquared(nearest))
        ? candidate
        : nearest
    }, null)
    if (target !== null) {
      return { status: 'hit', entityId: target.id }
    }
  }

  const isSpent = flight.traveled >= PROJECTILE_RULES.rangeTiles - FLIGHT_CONFIG.rangeEpsilon
  return isSpent ? { status: 'spent' } : { status: 'flying' }
}

export { advanceProjectile, launchProjectile }
export type { FlightBlocker, FlightOutcome, ProjectileFlight, ProjectileTarget }

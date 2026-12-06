import { describe, expect, test } from 'vitest'
import { advanceProjectile, launchProjectile } from '@/engine/projectile.helper.ts'
import { World } from '@/engine/world.ts'
import { PROJECTILE_RULES } from '@/shared/constants.ts'

const openHall = new World({
  rows: ['##############', '#S...........#', '#............#', '##############'],
  portals: {},
})

const flyUntilDone = (
  world: World,
  launch: Parameters<typeof launchProjectile>[0],
  targets: Parameters<typeof advanceProjectile>[3] = [],
  deltaMs = 16,
) => {
  const flight = launchProjectile(launch)
  for (let frame = 0; frame < 500; frame += 1) {
    const outcome = advanceProjectile(flight, deltaMs, world, targets)
    if (outcome.status !== 'flying') {
      return { flight, outcome, frames: frame + 1 }
    }
  }
  throw new Error('projectile never landed')
}

describe('projectile flight', () => {
  test('travels at the configured speed along the launch angle', () => {
    const flight = launchProjectile({ ownerId: 'a', kind: 'fire', x: 1, y: 1, angleDeg: 90 })
    const outcome = advanceProjectile(flight, 100, openHall, [])

    expect(outcome).toEqual({ status: 'flying' })
    expect(flight.x).toBeCloseTo(1)
    expect(flight.y).toBeCloseTo(1 + PROJECTILE_RULES.speedTilesPerSec / 10)
  })

  test('stops exactly at its range in open space', () => {
    const { flight, outcome } = flyUntilDone(openHall, {
      ownerId: 'a',
      kind: 'water',
      x: 1,
      y: 1,
      angleDeg: 0,
    })

    expect(outcome).toEqual({ status: 'spent' })
    expect(flight.traveled).toBeCloseTo(PROJECTILE_RULES.rangeTiles)
    expect(flight.x).toBeCloseTo(1 + PROJECTILE_RULES.rangeTiles)
  })

  test('stops before walls and solid objects without tunnelling on long frames', () => {
    const wallHit = flyUntilDone(
      openHall,
      { ownerId: 'a', kind: 'snow', x: 1, y: 1, angleDeg: -90 },
      [],
      100,
    )
    expect(wallHit.outcome).toEqual({ status: 'blocked' })
    expect(wallHit.flight.y).toBeGreaterThanOrEqual(0.5)

    const office = new World({
      rows: ['#######', '#S....#', '#######'],
      portals: {},
      objects: [{ asset: 'desk', x: 3, y: 1, w: 1, h: 1, solid: true }],
    })
    const deskHit = flyUntilDone(
      office,
      { ownerId: 'a', kind: 'fire', x: 1, y: 1, angleDeg: 0 },
      [],
      100,
    )
    expect(deskHit.outcome).toEqual({ status: 'blocked' })
    expect(deskHit.flight.x).toBeLessThan(2.5)
    expect(deskHit.flight.x).toBeGreaterThan(2)
  })

  test('hits the nearest other entity within the hit radius and ignores its owner', () => {
    const targets = [
      { id: 'a', x: 1, y: 1 },
      { id: 'far', x: 6, y: 1 },
      { id: 'near', x: 4, y: 1.3 },
      { id: 'beside', x: 4, y: 2 },
    ]
    const { outcome, flight } = flyUntilDone(
      openHall,
      { ownerId: 'a', kind: 'snow', x: 1, y: 1, angleDeg: 0 },
      targets,
      100,
    )

    expect(outcome).toEqual({ status: 'hit', entityId: 'near' })
    expect(flight.x).toBeLessThan(4)
  })
})

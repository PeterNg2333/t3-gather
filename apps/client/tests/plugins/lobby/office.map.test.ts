import { describe, expect, test } from 'vitest'
import { World } from '@/engine/world.ts'
import { officeMap } from '@/plugins/lobby/office.map.ts'
import { aimedAngle, facingAngle, nearbyPortal, spawnFor } from '@/plugins/lobby/lobby.helper.ts'

describe('office map', () => {
  test('every walkable office tile is reachable from spawn, including the farm portal', () => {
    const world = new World(officeMap())
    expect([world.width, world.height]).toEqual([32, 24])
    expect(world.spawnPoints).toHaveLength(15)
    expect(new Set(world.spawnPoints.map((point) => `${point.x},${point.y}`)).size).toBe(15)
    const visited = new Set<string>()
    const queue = [world.spawn]
    for (let index = 0; index < queue.length; index += 1) {
      const point = queue[index]
      const key = `${point.x},${point.y}`
      if (visited.has(key)) continue
      visited.add(key)
      for (const direction of ['up', 'down', 'left', 'right'] as const) {
        const next = world.step(point, direction)
        queue.push(next)
      }
    }
    const walkable = Array.from({ length: world.width * world.height }, (_, index) =>
      world.isWalkable(index % world.width, Math.floor(index / world.width)),
    ).filter(Boolean).length
    expect(visited.size).toBe(walkable)
    expect(world.portals).toHaveLength(3)
    expect(world.portals[0].id).toBe('qq-farm')
    expect(world.zones.map((zone) => zone.label)).toEqual([
      'Product team',
      'CX team',
      'Lounge',
      'Cafe',
      'Garden',
      'Art workshop',
      'PvP arena',
      'Personal bases',
    ])
    for (const uid of Array.from({ length: 15 }, (_, index) => `member-${index}`)) {
      const point = spawnFor(uid, world)
      expect(world.isWalkable(point.x, point.y)).toBe(true)
    }
  })

  test('portal prompts require standing on or immediately beside the portal', () => {
    const world = new World(officeMap())
    const portal = world.portals[0].tiles[0]
    expect(nearbyPortal(world, { x: portal.x, y: portal.y - 1 })?.id).toBe('qq-farm')
    expect(nearbyPortal(world, { x: portal.x - 1, y: portal.y - 1 })).toBeNull()
    expect(nearbyPortal(world, world.spawn)).toBeNull()
  })

  test('throws use whole positive degrees for keyboard and pointer aim', () => {
    expect(facingAngle('up')).toBe(270)
    expect(aimedAngle({ x: 4, y: 4 }, { x: 4, y: 0 })).toBe(270)
    expect(aimedAngle({ x: 4, y: 4 }, { x: 5, y: 5 })).toBe(45)
  })
})

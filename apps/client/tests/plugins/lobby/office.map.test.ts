import { describe, expect, test } from 'vitest'
import { World } from '@/engine/world.ts'
import { officeMap } from '@/plugins/lobby/office.map.ts'
import { aimedAngle, facingAngle, nearbyPortal, spawnFor } from '@/plugins/lobby/lobby.helper.ts'

describe('office map', () => {
  test('every walkable big-world tile is reachable from spawn, including Office 777, creek, bridges, and portals', () => {
    const layout = officeMap()
    const world = new World(layout)
    expect([world.width, world.height]).toEqual([48, 36])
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
    expect(world.portals.map((portal) => portal.id).sort()).toEqual([
      'personal-base',
      'qq-farm',
      'scene-artwork',
    ])
    expect(world.zones.map((zone) => zone.label)).toEqual([
      'Office · 777',
      'Product team',
      'Meeting room',
      'Pantry',
      'CX team',
      'Grand plaza',
      'Game boulevard',
      'Art workshop',
      'Cottage lane',
      'Shallow creek',
      'PvP arena',
    ])
    const deskObjects = world.objects.filter(
      (object) => object.asset.startsWith('desk-') && object.asset !== 'desk-plain',
    )
    expect(deskObjects).toHaveLength(30)
    const deskAssets = new Set(deskObjects.map((object) => object.asset))
    expect([...deskAssets].sort()).toEqual([
      'desk-boba',
      'desk-cx',
      'desk-design',
      'desk-pc',
      'desk-pm',
      'desk-ultrawide',
    ])
    expect(world.floorAt(33, 22)).toBe('floor-river')
    expect(world.isWalkable(33, 22)).toBe(true)
    expect(world.floorAt(33, 18)).toBe('floor-bridge')
    expect(world.isWalkable(33, 18)).toBe(true)
    expect(
      world.objects.filter((object) => object.asset === 'rug' && object.layer === 'floor'),
    ).toHaveLength(5)
    for (const asset of [
      'plaza-fountain',
      'cherry-tree',
      'cafe-umbrella',
      'gachapon',
      'notice-board',
      'flower-planter',
      'treehouse',
      'picnic-blanket',
    ]) {
      expect(world.objects.some((object) => object.asset === asset)).toBe(true)
    }
    for (const object of world.objects) {
      if (object.interaction?.kind === 'warp') {
        expect(world.isWalkable(object.interaction.to.x, object.interaction.to.y)).toBe(true)
      }
    }
    for (const uid of Array.from({ length: 15 }, (_, index) => `member-${index}`)) {
      const point = spawnFor(uid, world)
      expect(world.isWalkable(point.x, point.y)).toBe(true)
    }
  })

  test('portal prompts require standing on or immediately beside the portal', () => {
    const world = new World(officeMap())
    const farmPortal = world.portals.find((portal) => portal.id === 'qq-farm')!
    const tile = farmPortal.tiles[0]
    expect(nearbyPortal(world, { x: tile.x, y: tile.y + 1 })?.id).toBe('qq-farm')
    expect(nearbyPortal(world, { x: tile.x - 1, y: tile.y + 1 })).toBeNull()
    expect(nearbyPortal(world, world.spawn)).toBeNull()
  })

  test('throws use whole positive degrees for keyboard and pointer aim', () => {
    expect(facingAngle('up')).toBe(270)
    expect(aimedAngle({ x: 4, y: 4 }, { x: 4, y: 0 })).toBe(270)
    expect(aimedAngle({ x: 4, y: 4 }, { x: 5, y: 5 })).toBe(45)
  })
})

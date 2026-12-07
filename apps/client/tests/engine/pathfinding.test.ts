import { describe, expect, test } from 'vitest'
import { findObjectApproach, findPath } from '@/engine/pathfinding.helper.ts'
import { World } from '@/engine/world.ts'

describe('tile pathfinding', () => {
  test('takes a direct diagonal route when both side tiles are clear', () => {
    const world = new World({
      rows: ['######', '#S...#', '#....#', '#....#', '######'],
      portals: {},
    })
    expect(findPath(world, world.spawn, { x: 3, y: 3 })).toEqual([
      { x: 2, y: 2 },
      { x: 3, y: 3 },
    ])
  })
  test('routes around walls and solid furniture with adjacent walkable steps', () => {
    const world = new World({
      rows: ['########', '#S.#...#', '#..#...#', '#......#', '#......#', '########'],
      portals: {},
      objects: [{ asset: 'desk', x: 4, y: 3, w: 1, h: 1, solid: true }],
    })
    const target = { x: 6, y: 1 }
    const route = findPath(world, world.spawn, target)!
    expect(route.at(-1)).toEqual(target)
    let previous = world.spawn
    for (const point of route) {
      expect(world.isWalkable(point.x, point.y)).toBe(true)
      expect(Math.max(Math.abs(point.x - previous.x), Math.abs(point.y - previous.y))).toBe(1)
      expect(world.isWalkable(point.x, previous.y)).toBe(true)
      expect(world.isWalkable(previous.x, point.y)).toBe(true)
      previous = point
    }
    expect(route.some((point) => point.y >= 3)).toBe(true)
    expect(route).not.toContainEqual({ x: 4, y: 3 })
  })

  test('returns no path to an unreachable floor or a wall', () => {
    const world = new World({ rows: ['#######', '#S.#..#', '#######'], portals: {} })
    expect(findPath(world, world.spawn, { x: 4, y: 1 })).toBeNull()
    expect(findPath(world, world.spawn, { x: 3, y: 1 })).toBeNull()
    expect(findPath(world, world.spawn, world.spawn)).toEqual([])
  })

  test('chooses a reachable object edge instead of the closest blocked edge', () => {
    const world = new World({
      rows: ['########', '#S.#...#', '#..#...#', '#......#', '########'],
      portals: {},
      objects: [{ asset: 'table', x: 4, y: 1, w: 2, h: 2, solid: true }],
    })
    const route = findObjectApproach(world, world.spawn, world.objects[0])!
    expect(route.at(-1)).toEqual({ x: 4, y: 3 })
  })
})

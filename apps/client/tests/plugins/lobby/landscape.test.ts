import { describe, expect, test } from 'vitest'
import { LobbyNavigation } from '@/plugins/lobby/navigation.service.ts'
import { World } from '@/engine/world.ts'
import { findPath } from '@/engine/pathfinding.helper.ts'
import {
  CHUNKS,
  CHUNK_SIZE,
  LANDSCAPE,
  TERRAIN,
  terrainAt,
} from '@/plugins/lobby/landscape.catalog.ts'
import { officeMap } from '@/plugins/lobby/office.map.ts'
import { CHUNK_PIXELS, paintChunk } from '@/plugins/lobby/terrain.helper.ts'
import { REGIONS, SEASONS, seasonAt } from '@/shared/lobby/seasons.catalog.ts'

describe('Continuous Office terrain', () => {
  const world = new World(officeMap())
  test('each road tile belongs to one chunk and landscape collision follows the visible layer', () => {
    const seen = new Set<number>()
    const blocked = new Set<string>([TERRAIN.sea, TERRAIN.fence, TERRAIN.ridge])
    const errors: string[] = []
    for (const chunk of CHUNKS) {
      for (let n = 0; n < CHUNK_SIZE ** 2; n++) {
        const x = chunk.x + (n % CHUNK_SIZE),
          y = chunk.y + Math.floor(n / CHUNK_SIZE)
        seen.add(y * LANDSCAPE.width + x)
        const kind = terrainAt(x, y)
        if (blocked.has(kind) && world.isWalkable(x, y)) errors.push('open ' + x + ',' + y)
        if (
          (kind === TERRAIN.trail ||
            kind === TERRAIN.pier ||
            kind === TERRAIN.rock ||
            kind === TERRAIN.bamboo) &&
          !world.isWalkable(x, y)
        )
          errors.push('blocked ' + x + ',' + y)
      }
    }
    expect(CHUNKS).toHaveLength(48)
    expect(seen.size).toBe(world.width * world.height)
    expect(errors).toEqual([])
  })
  test('every tree and bamboo tile can be crossed or selected as a destination', () => {
    const plants = world.objects.filter(({ asset }) =>
      ['tree', 'cherry-tree', 'bamboo'].includes(asset),
    )
    expect(plants.length).toBeGreaterThan(40)
    for (const plant of plants) {
      expect(plant.solid).toBe(false)
      expect(plant.layer).toBe('world')
      for (let y = plant.y; y < plant.y + plant.h; y++) {
        for (let x = plant.x; x < plant.x + plant.w; x++) {
          expect(world.isWalkable(x, y), plant.id).toBe(true)
        }
      }
    }
    const start = { x: 17, y: 37 }
    const target = { x: 19, y: 37 }
    const visited: string[] = []
    const navigation = new LobbyNavigation(world, start, (object) => visited.push(object.asset))
    navigation.walkTo(target, world.objectAt(target.x, target.y))
    navigation.update(400, null)
    expect(navigation.tile).toEqual(target)
    expect(visited).toEqual(['bamboo'])
    navigation.update(150, 'right')
    expect(navigation.tile).toEqual({ x: 20, y: 37 })
  })
  test('the pier connects to the mountain trail and the creek reaches salt water', () => {
    const pier = { x: 61, y: 19 }
    const route = findPath(world, pier, { x: 54, y: 11 })!
    expect(route.every(({ x, y }) => world.isWalkable(x, y))).toBe(true)
    expect(world.step(pier, 'right')).toEqual(pier)
    expect(world.floorAt(61, 19)).toBe('floor-pier')
    expect(world.floorAt(54, 11)).toBe('floor-trail')
    expect(world.objectAt(48, 12)?.asset).toBe('bamboo')
    expect(world.isWalkable(49, 14)).toBe(false)
    expect(world.isWalkable(51, 5)).toBe(false)
    for (const x of [33, 34]) {
      for (let y = 14; y < 36; y++)
        expect(['floor-river', 'floor-bridge']).toContain(world.floorAt(x, y))
      expect(terrainAt(x, 36)).toBe(TERRAIN.sea)
      expect(world.isWalkable(x, 36)).toBe(false)
    }
    for (const [x, y] of [
      [-1, 25],
      [64, 25],
      [4, -1],
      [1, 48],
      [63, 47],
      [0, 0],
    ])
      expect(world.isWalkable(x, y)).toBe(false)
  })
  test('four regions coexist and walking between them never needs a warp or a clock', () => {
    expect(REGIONS.length * CHUNK_SIZE).toBe(LANDSCAPE.height)
    for (const band of REGIONS) expect(band.length * CHUNK_SIZE).toBe(LANDSCAPE.width)
    const stops = [
      { x: 8, y: 24 },
      { x: 23, y: 37 },
      { x: 48, y: 19 },
      { x: 53, y: 11 },
    ]
    expect(stops.map(({ x, y }) => seasonAt(x + 0.5, y + 0.5))).toEqual(SEASONS)
    let from = world.spawn
    for (const destination of stops) {
      const steps = findPath(world, from, destination)!
      expect(steps.length).toBeGreaterThan(0)
      expect(steps.every(({ x, y }) => world.isWalkable(x, y))).toBe(true)
      from = destination
    }
    expect(seasonAt(8, 24)).toBe('spring')
  })
  test('a road spans adjoining chunks and the snowline blends across the boundary', () => {
    const pixel = (x: number, y: number, col: number, row: number) => {
      const data = new Uint8ClampedArray(CHUNK_PIXELS * CHUNK_PIXELS * 4)
      paintChunk(data, x, y)
      const offset = (CHUNK_PIXELS * row + col) * 4
      return Array.from(data.subarray(offset, offset + 4))
    }
    const middle = 16 * 2 + 8
    const left = pixel(40, 16, CHUNK_PIXELS - 1, middle)
    const right = pixel(48, 16, 0, middle)
    expect(left[0]).toBeGreaterThan(left[2] + 60)
    expect(right[0]).toBeGreaterThan(right[2] + 60)
    expect(Math.abs(left[0] - right[0])).toBeLessThan(30)
    const snow = pixel(40, 8, 88, 32)
    const amber = pixel(40, 16, 88, 46)
    expect(snow[2]).toBeGreaterThan(210)
    expect(amber[2]).toBeLessThan(130)
    expect(Math.abs(pixel(40, 8, 88, 127)[2] - pixel(40, 16, 88, 0)[2])).toBeLessThan(20)
  })
})

import { describe, expect, test } from 'vitest'
import { World } from '@/engine/world.ts'
import { officeMap } from '@/plugins/lobby/office.map.ts'
import { RESIDENT_NPCS, RESIDENT_RULES } from '@/plugins/lobby/resident-npcs.catalog.ts'
import {
  residentLabelX,
  residentMotion,
  residentPatrol,
} from '@/plugins/lobby/resident-patrol.helper.ts'
import { ResidentNpcs } from '@/plugins/lobby/resident-npcs.layer.ts'

describe('resident contributor patrols', () => {
  const world = new World(officeMap())

  test.each([1.16, 1.5, 2])('labels leave the approaching player clear at zoom %s', (zoom) => {
    const self = { x: 720, y: 704 }
    const tag = { x: self.x - 32, y: self.y - 24, width: 140 / zoom, height: 24 / zoom }
    const left = residentLabelX(tag, self, 32, tag.x)
    expect(left + tag.width / 2).toBeLessThan(self.x - 16)
    const right = residentLabelX({ ...tag, x: self.x + 32 }, self, 32, tag.x)
    expect(right - tag.width / 2).toBeGreaterThan(self.x + 16)
    expect(residentLabelX({ ...tag, x: self.x + 1 }, self, 32, left)).toBe(left)
    expect(residentLabelX({ ...tag, x: self.x - 1 }, self, 32, right)).toBe(right)
    expect(residentLabelX({ ...tag, y: self.y - 65 }, self, 32, left)).toBe(tag.x)
    expect(residentLabelX({ ...tag, y: self.y + 25 }, self, 32, left)).toBe(tag.x)
    expect(residentLabelX({ ...tag, x: self.x + 96 }, self, 32, left)).toBe(self.x + 96)
    expect(residentLabelX(tag, null, 32, left)).toBe(tag.x)
  })

  test('all three contributors still patrol the plaza, with Simpo on the Arena approach', () => {
    expect(RESIDENT_NPCS.map(({ name }) => name)).toEqual(
      expect.arrayContaining(['PeterNg2333', 'mongzy0223', 'SChiu-project']),
    )
    const simpo = RESIDENT_NPCS.find(({ id }) => id === 'resident-npc:simpo')!
    expect(simpo).toMatchObject({
      name: 'SChiu-project',
      nickname: 'Simpo',
      role: 'Contributor',
      avatar: { presetId: 'avatar-3' },
    })
    const others = RESIDENT_NPCS.filter((resident) => resident !== simpo)
    const occupied = others.flatMap(({ route }) => residentPatrol(world, route))
    for (const stop of residentPatrol(world, simpo.route)) {
      expect(occupied).not.toContainEqual(stop)
      expect(Math.hypot(stop.x - 23, stop.y - 24)).toBeLessThan(RESIDENT_RULES.talkRadius)
    }
  })

  test('every patrol is closed, moves, and stays on walkable tiles without crossing objects', () => {
    for (const resident of RESIDENT_NPCS) {
      const path = residentPatrol(world, resident.route)
      expect(path.length).toBeGreaterThan(3)
      expect(path[0]).toEqual(path[path.length - 1])
      for (let index = 1; index < path.length; index += 1) {
        const previous = path[index - 1]
        const point = path[index]
        expect(Math.abs(point.x - previous.x) + Math.abs(point.y - previous.y)).toBe(1)
        expect(world.isWalkable(point.x, point.y)).toBe(true)
      }
      const positions = new Set<string>()
      for (let now = 0; now < 30_000; now += 125) {
        const motion = residentMotion(path, now)!
        expect(world.isWalkable(Math.round(motion.px), Math.round(motion.py))).toBe(true)
        expect(motion.frame).toBeGreaterThanOrEqual(0)
        expect(motion.frame).toBeLessThanOrEqual(2)
        positions.add(`${motion.px},${motion.py}`)
      }
      expect(positions.size).toBeGreaterThan(20)
    }
  })

  test('time is deterministic across clients, including negative and large timestamps', () => {
    const path = residentPatrol(world, RESIDENT_NPCS[0].route)
    for (const now of [-1000, 0, 1000, 1_797_163_200_000, Number.MAX_SAFE_INTEGER]) {
      const a = residentMotion(path, now)!
      expect(a).toEqual(residentMotion(path, now))
      expect(Number.isFinite(a.px) && Number.isFinite(a.py)).toBe(true)
    }
    expect(residentMotion(path, 0)).not.toEqual(residentMotion(path, 500))
  })

  test('missing, blocked, single-point, and non-finite patrols fail safely', () => {
    expect(residentMotion([], 100)).toBeNull()
    expect(residentPatrol(world, [{ x: -1, y: -1 }])).toEqual([])
    const start = world.spawn
    for (const now of [0, -1, Infinity, NaN]) {
      expect(residentMotion([start], now)).toEqual({
        px: start.x,
        py: start.y,
        facing: 'down',
        moving: false,
        frame: 0,
      })
    }
    const path = residentPatrol(world, RESIDENT_NPCS[0].route)
    expect(residentMotion(path, Infinity)?.moving).toBe(false)
    expect(residentMotion(path, NaN)?.moving).toBe(false)
  })

  test('NPCs have a distinct namespace and only approved public display information', () => {
    expect(new Set(RESIDENT_NPCS.map(({ id }) => id)).size).toBe(RESIDENT_NPCS.length)
    for (const resident of RESIDENT_NPCS) {
      expect(resident.id.startsWith(RESIDENT_RULES.prefix)).toBe(true)
      expect(Object.keys(resident).sort()).toEqual([
        'avatar',
        'color',
        'id',
        'lines',
        'name',
        ...(resident.nickname ? ['nickname'] : []),
        'role',
        'route',
      ])
      expect(resident.lines.length).toBeGreaterThan(1)
      expect(resident.color).toBeGreaterThan(0)
    }
  })

  test('NPCs cannot enter player presence subscriptions during viewport entry or cleanup', () => {
    const residents = RESIDENT_NPCS.map(({ id }) => id)
    const filtered = ResidentNpcs.playerInterest({
      inView: new Set(['alice', ...residents]),
      entered: [...residents, 'alice'],
      left: [...residents, 'bob'],
    })
    expect([...filtered.inView]).toEqual(['alice'])
    expect(filtered.entered).toEqual(['alice'])
    expect(filtered.left).toEqual(['bob'])
  })
})

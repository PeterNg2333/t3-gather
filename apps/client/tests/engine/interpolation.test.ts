import { describe, expect, test, vi } from 'vitest'
import { LocalMotion, RemoteMotion } from '@/engine/interpolation.ts'
import { World } from '@/engine/world.ts'
import type { GridPosition } from '@/shared/types.ts'

const createOpenWorld = () =>
  new World({
    rows: ['######', '#S...#', '#....#', '######'],
    portals: {},
  })

describe('LocalMotion', () => {
  test('diagonal movement has the same distance per second as straight movement', () => {
    const world = createOpenWorld()
    const diagonal = new LocalMotion(world, world.spawn)
    const straight = new LocalMotion(world, world.spawn)
    diagonal.setDirection('down-right')
    straight.setDirection('right')
    const a = diagonal.update(150)
    const b = straight.update(150)
    expect(a.px).toBeGreaterThan(1)
    expect(a.py).toBeGreaterThan(1)
    expect(Math.hypot(a.px - 1, a.py - 1)).toBeCloseTo(b.px - 1)
    expect(a.facing).toBe('right')
  })

  test('diagonals and knockback cannot cross wall corners', () => {
    const world = new World({ rows: ['#####', '#S#.#', '#...#', '#####'], portals: {} })
    const motion = new LocalMotion(world, world.spawn)
    motion.setDirection('down-right')
    expect(motion.update(300)).toMatchObject({ px: 1, py: 1 })
    motion.knockback('down-right')
    expect(motion.update(300)).toMatchObject({ px: 1, py: 1 })
    motion.knockback('down')
    expect(motion.update(150)).toMatchObject({ px: 1, py: 1.5 })
    expect(motion.update(150)).toMatchObject({ px: 1, py: 2 })
    expect(motion.isKnockedBack).toBe(false)
  })
  test('starts idle on the spawn tile and stays idle with no direction held', () => {
    const world = createOpenWorld()
    const motion = new LocalMotion(world, world.spawn)

    expect(motion.tile).toEqual({ x: 1, y: 1 })
    expect(motion.state).toEqual({
      px: 1,
      py: 1,
      facing: 'down',
      moving: false,
      frame: 0,
    })

    expect(motion.update(100)).toEqual(motion.state)
  })

  test('turns in place without moving or emitting steps when blocked by a wall', () => {
    const world = createOpenWorld()
    const motion = new LocalMotion(world, world.spawn)
    const onStep = vi.fn()
    motion.onStep(onStep)

    motion.setDirection('up')
    const state = motion.update(100)

    expect(state).toEqual({
      px: 1,
      py: 1,
      facing: 'up',
      moving: false,
      frame: 0,
    })
    expect(motion.tile).toEqual({ x: 1, y: 1 })
    expect(onStep).not.toHaveBeenCalled()
  })

  test('interpolates across a tile, alternates walk frames 0-1-0-2, and fires onStep per tile', () => {
    const world = createOpenWorld()
    const motion = new LocalMotion(world, world.spawn, { stepMs: 100 })
    const reachedTiles: GridPosition[] = []
    const unsubscribe = motion.onStep((tile) => reachedTiles.push(tile))

    motion.setDirection('right')

    const stepOneFirstHalf = motion.update(25)
    expect(stepOneFirstHalf.px).toBeCloseTo(1.25)
    expect(stepOneFirstHalf.py).toBe(1)
    expect(stepOneFirstHalf.moving).toBe(true)
    expect(stepOneFirstHalf.frame).toBe(1)

    const stepOneSecondHalf = motion.update(50)
    expect(stepOneSecondHalf.px).toBeCloseTo(1.75)
    expect(stepOneSecondHalf.frame).toBe(0)

    const stepTwoFirstHalf = motion.update(50)
    expect(reachedTiles).toEqual([{ x: 2, y: 1 }])
    expect(motion.tile).toEqual({ x: 2, y: 1 })
    expect(stepTwoFirstHalf.px).toBeCloseTo(2.25)
    expect(stepTwoFirstHalf.frame).toBe(2)

    motion.setDirection(null)
    const afterRelease = motion.update(100)
    expect(reachedTiles).toEqual([
      { x: 2, y: 1 },
      { x: 3, y: 1 },
    ])
    expect(afterRelease).toEqual({
      px: 3,
      py: 1,
      facing: 'right',
      moving: false,
      frame: 0,
    })

    unsubscribe()
    motion.setDirection('down')
    motion.update(100)
    expect(reachedTiles).toHaveLength(2)
  })

  test('ignores non-positive deltaMs and rejects non-positive stepMs', () => {
    const world = createOpenWorld()
    expect(() => new LocalMotion(world, world.spawn, { stepMs: 0 })).toThrow(/positive/)

    const motion = new LocalMotion(world, world.spawn)
    motion.setDirection('right')
    expect(motion.update(0).px).toBe(1)
    expect(motion.update(-16).px).toBe(1)
  })
})

describe('RemoteMotion', () => {
  test('chases newer samples at walking speed and ignores older timestamps', () => {
    const motion = new RemoteMotion(
      { x: 1, y: 1, f: 'down', m: false, t: 1000 },
      { speedTilesPerSec: 10, snapTiles: 3, walkFrameMs: 100 },
    )

    motion.push({ x: 3, y: 1, f: 'right', m: true, t: 1100 })
    motion.push({ x: 0, y: 0, f: 'left', m: false, t: 1050 })

    const halfway = motion.update(100)
    expect(halfway.px).toBeCloseTo(2)
    expect(halfway.py).toBe(1)
    expect(halfway.facing).toBe('right')
    expect(halfway.moving).toBe(true)
    expect(halfway.frame).toBe(1)

    const arrivedWhileMoving = motion.update(100)
    expect(arrivedWhileMoving.px).toBe(3)
    expect(arrivedWhileMoving.moving).toBe(true)
    expect(arrivedWhileMoving.frame).toBe(0)

    motion.push({ x: 3, y: 1, f: 'right', m: false, t: 1300 })
    const stopped = motion.update(50)
    expect(stopped).toEqual({
      px: 3,
      py: 1,
      facing: 'right',
      moving: false,
      frame: 0,
    })
  })

  test('snaps immediately when target gap exceeds snapTiles', () => {
    const motion = new RemoteMotion(
      { x: 1, y: 1, f: 'down', m: false, t: 100 },
      { speedTilesPerSec: 5, snapTiles: 3 },
    )

    motion.push({ x: 6, y: 1, f: 'right', m: false, t: 200 })
    const snapped = motion.update(16)

    expect(snapped).toEqual({
      px: 6,
      py: 1,
      facing: 'right',
      moving: false,
      frame: 0,
    })
  })

  test('validates positive configuration options and ignores non-positive deltaMs', () => {
    const sample = { x: 0, y: 0, f: 'down' as const, m: false, t: 0 }
    expect(() => new RemoteMotion(sample, { speedTilesPerSec: 0 })).toThrow(/speedTilesPerSec/)
    expect(() => new RemoteMotion(sample, { snapTiles: -1 })).toThrow(/snapTiles/)
    expect(() => new RemoteMotion(sample, { walkFrameMs: 0 })).toThrow(/walkFrameMs/)

    const motion = new RemoteMotion(sample)
    motion.push({ x: 1, y: 0, f: 'right', m: true, t: 100 })
    expect(motion.update(0).px).toBe(0)
    expect(motion.update(-10).px).toBe(0)
  })
})

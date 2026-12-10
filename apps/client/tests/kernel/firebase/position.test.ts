import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { GatedFeed, PositionPublisher } from '@/kernel/firebase/position.service.ts'
import { buildRoster } from '@/kernel/firebase/presence.helper.ts'
import type { PositionSample } from '@/shared/types.ts'

const at = (x: number, overrides: Partial<PositionSample> = {}): PositionSample => ({
  x,
  y: 2,
  f: 'right',
  m: true,
  t: 0,
  ...overrides,
})

describe('PositionPublisher', () => {
  let writes: PositionSample[]
  let writtenAt: number[]
  let publisher: PositionPublisher

  beforeEach(() => {
    vi.useFakeTimers()
    writes = []
    writtenAt = []
    publisher = new PositionPublisher(
      (sample) => {
        writes.push(sample)
        writtenAt.push(Date.now())
      },
      () => Date.now() + 1000.4,
    )
    publisher.setEnabled(true)
  })

  afterEach(() => vi.useRealTimers())

  test('writes the first sample at once, quantised and stamped with server time', () => {
    publisher.publish(at(3.4, { y: 1.6 }))
    expect(writes).toEqual([{ x: 3, y: 2, f: 'right', m: true, t: Date.now() + 1000 }])
  })

  test('drops samples that do not change the motion', () => {
    publisher.publish(at(3))
    vi.advanceTimersByTime(500)
    publisher.publish(at(3.2))
    vi.advanceTimersByTime(500)
    expect(writes).toHaveLength(1)
  })

  test('publishes stationary mount changes through the existing throttle without idle writes', () => {
    publisher.publish(at(3, { m: false }))
    publisher.publish(at(3, { m: false, mount: 'horse' }))
    vi.advanceTimersByTime(200)
    expect(writes.map((sample) => sample.mount)).toEqual([undefined, 'horse'])
    publisher.publish(at(3, { m: false, mount: 'horse' }))
    vi.advanceTimersByTime(200)
    expect(writes).toHaveLength(2)
    publisher.publish(at(3, { m: false }))
    vi.advanceTimersByTime(200)
    expect(writes.map((sample) => sample.mount)).toEqual([undefined, 'horse', undefined])
  })

  test('limits straight movement to 5 writes per second', () => {
    publisher.publish(at(0))
    for (let step = 1; step <= 20; step += 1) {
      vi.advanceTimersByTime(50)
      publisher.publish(at(step))
    }
    vi.advanceTimersByTime(200)
    const gaps = writtenAt.slice(1).map((time, index) => time - writtenAt[index])
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(200)
    expect(writes.at(-1)?.x).toBe(20)
  })

  test('writes turns and stops immediately', () => {
    publisher.publish(at(0))
    vi.advanceTimersByTime(10)
    publisher.publish(at(0, { f: 'up' }))
    publisher.publish(at(0, { f: 'up', m: false }))
    expect(writes.map((sample) => [sample.f, sample.m])).toEqual([
      ['right', true],
      ['up', true],
      ['up', false],
    ])
  })

  test('writes nothing while disabled and restarts fresh afterwards', () => {
    publisher.publish(at(0))
    publisher.setEnabled(false)
    publisher.publish(at(1))
    vi.advanceTimersByTime(1000)
    publisher.setEnabled(true)
    publisher.publish(at(0))
    expect(writes.map((sample) => sample.x)).toEqual([0, 0])
  })
})

describe('GatedFeed', () => {
  test('attaches only while open and watched, and fans out samples', () => {
    const detach = vi.fn()
    let forward: ((uid: string, sample: PositionSample | null) => void) | null = null
    const feed = new GatedFeed<[string, PositionSample | null]>((receive) => {
      forward = receive
      return detach
    })
    const first = vi.fn()
    const second = vi.fn()
    const stopFirst = feed.watch(first)
    expect(feed.isAttached).toBe(false)

    feed.setOpen(true)
    feed.watch(second)
    expect(feed.isAttached).toBe(true)
    forward!('bob', at(1))
    expect(first).toHaveBeenCalledWith('bob', at(1))
    expect(second).toHaveBeenCalledWith('bob', at(1))

    feed.setOpen(false)
    expect(detach).toHaveBeenCalledTimes(1)
    feed.setOpen(true)
    stopFirst()
    expect(feed.isAttached).toBe(true)
  })
})

describe('buildRoster', () => {
  test('marks users with sessions online and keeps the newest location', () => {
    const roster = buildRoster({
      alice: {
        lastSeen: 5,
        sessions: {
          old: { location: { area: 'lobby' }, lastSeen: 10 },
          new: { location: { area: 'game', gameId: 'gomoku', roomId: 'main' }, lastSeen: 20 },
        },
      },
      bob: { lastSeen: 7 },
      broken: { sessions: 'nope' },
    })
    expect(roster).toEqual({
      alice: {
        uid: 'alice',
        online: true,
        sessionCount: 2,
        location: { area: 'game', gameId: 'gomoku', roomId: 'main' },
        lastSeen: 20,
        t3Active: false,
      },
      bob: {
        uid: 'bob',
        online: false,
        sessionCount: 0,
        location: null,
        lastSeen: 7,
        t3Active: false,
      },
    })
  })

  test('returns an empty roster for an empty database', () => {
    expect(buildRoster(null)).toEqual({})
  })

  test('aggregates T3 activity across live tabs and defaults absent or offline activity to false', () => {
    const roster = buildRoster({
      active: {
        sessions: {
          older: { location: { area: 'lobby' }, lastSeen: 1, t3Active: true },
          newest: { location: { area: 'lobby' }, lastSeen: 2, t3Active: false },
        },
      },
      idle: { sessions: { tab: { location: { area: 'lobby' }, lastSeen: 1 } } },
      offline: { lastSeen: 5 },
      invalid: { sessions: { tab: { location: { area: 'lobby' }, lastSeen: 1, t3Active: 'yes' } } },
    })
    expect(roster.active?.t3Active).toBe(true)
    expect(roster.idle?.t3Active).toBe(false)
    expect(roster.offline?.t3Active).toBe(false)
    expect(roster.invalid).toBeUndefined()
  })
})

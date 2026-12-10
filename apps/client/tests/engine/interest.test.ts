import { describe, expect, test } from 'vitest'
import { InterestTracker, type Point, type Rect } from '@/engine/interest.helper.ts'

const VIEW: Rect = { x: 0, y: 0, width: 100, height: 50 }
const MARGINS = { enter: 10, leave: 20 }

const at = (id: string, x: number, y: number): readonly [string, Point] => [id, { x, y }]

describe('InterestTracker', () => {
  test('rejects margins without a gap, negative, or non-finite', () => {
    expect(() => new InterestTracker({ enter: 10, leave: 10 })).toThrow(RangeError)
    expect(() => new InterestTracker({ enter: 10, leave: 5 })).toThrow(RangeError)
    expect(() => new InterestTracker({ enter: -1, leave: 5 })).toThrow(RangeError)
    expect(() => new InterestTracker({ enter: Number.NaN, leave: 5 })).toThrow(RangeError)
    expect(() => new InterestTracker({ enter: 0, leave: Infinity })).toThrow(RangeError)
    expect(() => new InterestTracker({ enter: 0, leave: 1 })).not.toThrow()
  })

  test('enters at exactly the enter margin and not one unit beyond', () => {
    const tracker = new InterestTracker<string>(MARGINS)
    const change = tracker.update(VIEW, [
      at('left-edge', -10, 25),
      at('right-edge', 110, 25),
      at('top-edge', 50, -10),
      at('bottom-edge', 50, 60),
      at('beyond', -10.5, 25),
    ])
    expect(change.entered).toEqual(['left-edge', 'right-edge', 'top-edge', 'bottom-edge'])
    expect(change.left).toEqual([])
    expect([...change.inView]).toEqual(['left-edge', 'right-edge', 'top-edge', 'bottom-edge'])
  })

  test('leaves only past the leave margin, which is wider than the enter margin', () => {
    const tracker = new InterestTracker<string>(MARGINS)
    tracker.update(VIEW, [at('a', 50, 25)])
    expect(tracker.update(VIEW, [at('a', -15, 25)]).left).toEqual([])
    expect(tracker.update(VIEW, [at('a', -20, 25)]).left).toEqual([])
    const change = tracker.update(VIEW, [at('a', -20.5, 25)])
    expect(change.left).toEqual(['a'])
    expect(change.inView.has('a')).toBe(false)
    expect(tracker.update(VIEW, [at('a', -15, 25)]).entered).toEqual([])
    expect(tracker.update(VIEW, [at('a', -10, 25)]).entered).toEqual(['a'])
  })

  test('an entity that oscillates at the edge changes state once, not every frame', () => {
    const tracker = new InterestTracker<string>(MARGINS)
    const transitions: string[] = []
    for (let frame = 0; frame < 40; frame += 1) {
      const x = frame % 2 === 0 ? -9 : -19
      const change = tracker.update(VIEW, [at('edge', x, 25)])
      for (const id of change.entered) transitions.push(`enter:${id}`)
      for (const id of change.left) transitions.push(`leave:${id}`)
    }
    expect(transitions).toEqual(['enter:edge'])
  })

  test('returns the same view set while nothing changes', () => {
    const tracker = new InterestTracker<string>(MARGINS)
    const first = tracker.update(VIEW, [at('a', 1, 1)])
    const second = tracker.update(VIEW, [at('a', 2, 2)])
    expect(second.inView).toBe(first.inView)
    expect(second.entered).toHaveLength(0)
    expect(second.left).toHaveLength(0)
    const third = tracker.update(VIEW, [at('a', 2, 2), at('b', 3, 3)])
    expect(third.inView).not.toBe(first.inView)
    expect(first.inView.has('b')).toBe(false)
  })

  test('handles zero-size, negative-origin, and inverted views', () => {
    const point = new InterestTracker<string>(MARGINS)
    const zero: Rect = { x: 0, y: 0, width: 0, height: 0 }
    expect(point.update(zero, [at('in', 10, -10), at('out', 11, 0)]).entered).toEqual(['in'])

    const negative = new InterestTracker<string>(MARGINS)
    const view: Rect = { x: -200, y: -100, width: 50, height: 50 }
    expect(
      negative.update(view, [at('a', -210, -110), at('b', -140, -40), at('c', 0, 0)]).entered,
    ).toEqual(['a', 'b'])

    const inverted = new InterestTracker<string>(MARGINS)
    const flipped: Rect = { x: 100, y: 50, width: -100, height: -50 }
    expect(inverted.update(flipped, [at('a', 50, 25), at('b', 150, 25)]).entered).toEqual(['a'])
  })

  test('reports ids removed between updates as left', () => {
    const tracker = new InterestTracker<string>(MARGINS)
    tracker.update(VIEW, [at('a', 1, 1), at('b', 2, 2), at('c', 300, 300)])
    const change = tracker.update(VIEW, [at('b', 2, 2)])
    expect(change.left).toEqual(['a'])
    expect([...change.inView]).toEqual(['b'])
    expect(tracker.update(VIEW, []).left).toEqual(['b'])
    expect(tracker.update(VIEW, [at('a', 1, 1)]).entered).toEqual(['a'])
  })

  test('ignores a duplicate id in the same update and treats invalid points as outside', () => {
    const tracker = new InterestTracker<string>(MARGINS)
    const change = tracker.update(VIEW, [
      at('dup', 1, 1),
      at('dup', 900, 900),
      at('nan', Number.NaN, 1),
    ])
    expect(change.entered).toEqual(['dup'])
    expect(change.left).toEqual([])
    expect(change.inView.has('nan')).toBe(false)
  })

  test('tracks many entities and follows a moving view', () => {
    const tracker = new InterestTracker<number>({ enter: 0, leave: 1 })
    const points = Array.from({ length: 1000 }, (_, id) => [id, { x: id, y: 0 }] as const)
    const first = tracker.update({ x: 0, y: 0, width: 99, height: 0 }, points)
    expect(first.entered).toHaveLength(100)
    expect(first.inView.size).toBe(100)
    const moved = tracker.update({ x: 500, y: 0, width: 99, height: 0 }, points)
    expect(moved.left).toHaveLength(100)
    expect(moved.entered).toEqual(Array.from({ length: 100 }, (_, index) => 500 + index))
    expect(moved.inView.size).toBe(100)
  })

  test('accepts any iterable of points, including a generator', () => {
    const tracker = new InterestTracker<string>(MARGINS)
    function* points(): Generator<readonly [string, Point]> {
      yield at('a', 1, 1)
      yield at('b', 500, 500)
    }
    expect(tracker.update(VIEW, points()).entered).toEqual(['a'])
  })
})

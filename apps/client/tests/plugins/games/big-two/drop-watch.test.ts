import { describe, expect, it } from 'vitest'
import { TIMING } from '@/plugins/games/big-two/model/constants.ts'
import { createDropWatch } from '@/plugins/games/big-two/model/drop-watch.helper.ts'

describe('big two drop watch', () => {
  it('waits the full grace period before reporting a dropped player', () => {
    const watch = createDropWatch(TIMING.graceMs)
    const absent = (uid: string) => uid === 'a'
    expect(watch.observe(0, ['a', 'b'], absent)).toEqual([])
    expect(watch.nextDue()).toBe(TIMING.graceMs)
    expect(watch.observe(9_999, ['a', 'b'], absent)).toEqual([])
    expect(watch.observe(10_000, ['a', 'b'], absent)).toEqual(['b'])
    expect(watch.nextDue()).toBeNull()
    expect(watch.observe(11_000, ['a', 'b'], absent)).toEqual([])
  })

  it('resets the grace period when a player returns before it expires', () => {
    const watch = createDropWatch(10_000)
    expect(watch.observe(0, ['a'], () => false)).toEqual([])
    expect(watch.nextDue()).toBe(10_000)
    expect(watch.observe(5_000, ['a'], () => true)).toEqual([])
    expect(watch.nextDue()).toBeNull()
    expect(watch.observe(6_000, ['a'], () => false)).toEqual([])
    expect(watch.observe(15_999, ['a'], () => false)).toEqual([])
    expect(watch.observe(16_000, ['a'], () => false)).toEqual(['a'])
  })

  it('reports each dropped player once and notices multiple drops', () => {
    const watch = createDropWatch(10_000)
    expect(watch.observe(0, ['a', 'b', 'c'], (uid) => uid === 'c')).toEqual([])
    expect(watch.nextDue()).toBe(10_000)
    expect(watch.observe(10_000, ['a', 'b', 'c'], (uid) => uid === 'c')).toEqual(['a', 'b'])
    expect(watch.observe(10_001, ['a', 'b', 'c'], (uid) => uid === 'c')).toEqual([])
  })

  it('forgets players who leave the seat list', () => {
    const watch = createDropWatch(10_000)
    expect(watch.observe(0, ['a'], () => false)).toEqual([])
    expect(watch.nextDue()).toBe(10_000)
    const next = watch.observe(4_000, [], () => false)
    expect(next).toEqual([])
    expect(watch.nextDue()).toBeNull()
    expect(watch.observe(20_000, ['a'], () => false)).toEqual([])
    expect(watch.observe(29_999, ['a'], () => false)).toEqual([])
    expect(watch.observe(30_000, ['a'], () => false)).toEqual(['a'])
  })
})

import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  canonicalDmId,
  clamp,
  formatShortTime,
  isHexColor,
  isPluginId,
  throttle,
} from './helpers.ts'

describe('clamp', () => {
  test('keeps values inside the range', () => {
    expect([clamp(-1, 0, 10), clamp(5, 0, 10), clamp(11, 0, 10)]).toEqual([0, 5, 10])
  })
})

describe('canonicalDmId', () => {
  test('gives both users the same ID', () => {
    expect(canonicalDmId('bob', 'alice')).toBe('dm_alice_bob')
    expect(canonicalDmId('alice', 'bob')).toBe('dm_alice_bob')
  })

  test('refuses a DM with yourself', () => {
    expect(() => canonicalDmId('alice', 'alice')).toThrow()
  })
})

describe('throttle', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  test('runs the first call now and the last call at the end of the window', () => {
    vi.useFakeTimers()
    const fn = vi.fn()
    const throttled = throttle(fn, 200)

    throttled.call(1)
    throttled.call(2)
    throttled.call(3)
    expect(fn.mock.calls).toEqual([[1]])

    vi.advanceTimersByTime(200)
    expect(fn.mock.calls).toEqual([[1], [3]])

    vi.advanceTimersByTime(500)
    throttled.call(4)
    expect(fn.mock.calls).toEqual([[1], [3], [4]])
  })

  test('cancel drops the pending call', () => {
    vi.useFakeTimers()
    const fn = vi.fn()
    const throttled = throttle(fn, 200)

    throttled.call(1)
    throttled.call(2)
    throttled.cancel()
    vi.advanceTimersByTime(500)
    expect(fn.mock.calls).toEqual([[1]])
  })
})

describe('formatShortTime', () => {
  // 2026-12-06 23:30 JST = 14:30 UTC
  const now = Date.UTC(2026, 11, 6, 14, 30)

  test('shows the time for the same JST day', () => {
    expect(formatShortTime(Date.UTC(2026, 11, 6, 5, 5), now)).toBe('14:05')
  })

  test('shows the date for another JST day, even when UTC says the same day', () => {
    // now: Dec 7 01:00 JST (Dec 6 16:00 UTC); message: Dec 6 19:00 JST (Dec 6 10:00 UTC)
    expect(formatShortTime(Date.UTC(2026, 11, 6, 10, 0), Date.UTC(2026, 11, 6, 16, 0))).toBe(
      'Dec 6',
    )
  })

  test('accepts another time zone', () => {
    expect(formatShortTime(Date.UTC(2026, 11, 6, 5, 5), now, 'UTC')).toBe('05:05')
  })
})

describe('validators', () => {
  test('isHexColor accepts lower-case #rrggbb only', () => {
    expect(['#a1b2c3', '#A1B2C3', '#abc', 'a1b2c3', 42].map(isHexColor)).toEqual([
      true,
      false,
      false,
      false,
      false,
    ])
  })

  test('isPluginId follows the registry pattern', () => {
    expect(['chat', 'star-game2', '2chat', 'Chat', '', 'a'.repeat(65)].map(isPluginId)).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
    ])
  })
})

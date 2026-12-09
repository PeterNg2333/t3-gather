import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  Throttler,
  canonicalDmId,
  clamp,
  formatCountdown,
  formatShortTime,
  isHexColor,
  isPluginId,
} from '@/shared/helpers/index.ts'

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

describe('Throttler', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  test('runs the first call now and the last call at the end of the window', () => {
    vi.useFakeTimers()
    const callback = vi.fn()
    const throttler = new Throttler(callback, 200)

    throttler.call(1)
    throttler.call(2)
    throttler.call(3)
    expect(callback.mock.calls).toEqual([[1]])

    vi.advanceTimersByTime(200)
    expect(callback.mock.calls).toEqual([[1], [3]])

    vi.advanceTimersByTime(500)
    throttler.call(4)
    expect(callback.mock.calls).toEqual([[1], [3], [4]])
  })

  test('cancel drops the pending call', () => {
    vi.useFakeTimers()
    const callback = vi.fn()
    const throttler = new Throttler(callback, 200)

    throttler.call(1)
    throttler.call(2)
    throttler.cancel()
    vi.advanceTimersByTime(500)
    expect(callback.mock.calls).toEqual([[1]])
  })

  test('callNow runs at once, drops the pending call, and starts a new window', () => {
    vi.useFakeTimers()
    const callback = vi.fn()
    const throttler = new Throttler(callback, 200)

    throttler.call(1)
    throttler.call(2)
    throttler.callNow(3)
    throttler.call(4)
    expect(callback.mock.calls).toEqual([[1], [3]])

    vi.advanceTimersByTime(200)
    expect(callback.mock.calls).toEqual([[1], [3], [4]])
  })
})

describe('formatCountdown', () => {
  test('rounds up to whole seconds and pads the seconds', () => {
    expect(formatCountdown(61_001)).toBe('1:02')
    expect(formatCountdown(9_000)).toBe('0:09')
    expect(formatCountdown(-5)).toBe('0:00')
  })
})

describe('formatShortTime', () => {
  const referenceTimestamp = Date.UTC(2026, 11, 6, 14, 30)

  test('shows the time for the same JST day', () => {
    expect(formatShortTime(Date.UTC(2026, 11, 6, 5, 5), referenceTimestamp)).toBe('14:05')
  })

  test('shows the date for another JST day, even when UTC says the same day', () => {
    expect(formatShortTime(Date.UTC(2026, 11, 6, 10, 0), Date.UTC(2026, 11, 6, 16, 0))).toBe(
      'Dec 6',
    )
  })

  test('accepts another time zone', () => {
    expect(formatShortTime(Date.UTC(2026, 11, 6, 5, 5), referenceTimestamp, 'UTC')).toBe('05:05')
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

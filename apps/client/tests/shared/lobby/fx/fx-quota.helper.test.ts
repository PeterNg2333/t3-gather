import { describe, expect, test } from 'vitest'
import {
  checkCast,
  dayIndex,
  FX_QUOTA,
  nextDayStartMs,
  quotaAfterCast,
} from '@/shared/lobby/fx/fx-quota.helper.ts'

const DAY = FX_QUOTA.dayMs
const NOON = 20_000 * DAY + 12 * 3_600_000

describe('effect quota', () => {
  test('a first cast is always allowed', () => {
    expect(checkCast(null, NOON)).toEqual({ ok: true })
  })

  test('a cast inside 60 seconds is blocked until the cooldown ends', () => {
    const quota = { t: NOON - 59_999, d: dayIndex(NOON), c: 1 }
    expect(checkCast(quota, NOON)).toEqual({ ok: false, reason: 'cooldown', retryAtMs: NOON + 1 })
    expect(checkCast({ ...quota, t: NOON - 60_000 }, NOON)).toEqual({ ok: true })
  })

  test('the 21st cast of a UTC day is blocked until midnight UTC', () => {
    const quota = { t: NOON - 120_000, d: dayIndex(NOON), c: 20 }
    expect(checkCast(quota, NOON)).toEqual({
      ok: false,
      reason: 'daily',
      retryAtMs: nextDayStartMs(NOON),
    })
    expect(nextDayStartMs(NOON)).toBe(20_001 * DAY)
  })

  test('a new UTC day resets the count', () => {
    const quota = { t: 20_000 * DAY + DAY - 70_000, d: 20_000, c: 20 }
    const next = 20_001 * DAY + 1000
    expect(checkCast(quota, next)).toEqual({ ok: true })
    expect(quotaAfterCast(quota, next)).toEqual({ t: next, d: 20_001, c: 1 })
  })

  test('counts casts within one day', () => {
    const first = quotaAfterCast(null, NOON)
    expect(first).toEqual({ t: NOON, d: 20_000, c: 1 })
    expect(quotaAfterCast(first, NOON + 61_000).c).toBe(2)
  })
})

import { afterEach, expect, test, vi } from 'vitest'
import { startVisibleInterval } from '@/shared/helpers/visible-interval.helper.ts'

afterEach(() => vi.useRealTimers())

test('hidden farm clocks stop scheduling work and immediately catch up on return', () => {
  vi.useFakeTimers()
  const target = Object.assign(new EventTarget(), { hidden: false })
  const tick = vi.fn()
  const stop = startVisibleInterval(tick, 1000, target)
  expect(tick).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(2000)
  expect(tick).toHaveBeenCalledTimes(3)
  target.hidden = true
  target.dispatchEvent(new Event('visibilitychange'))
  expect(vi.getTimerCount()).toBe(0)
  vi.advanceTimersByTime(60_000)
  expect(tick).toHaveBeenCalledTimes(3)
  target.hidden = false
  target.dispatchEvent(new Event('visibilitychange'))
  target.dispatchEvent(new Event('visibilitychange'))
  expect(vi.getTimerCount()).toBe(2)
  const resumed = tick.mock.calls.length
  vi.advanceTimersByTime(1000)
  expect(tick).toHaveBeenCalledTimes(resumed + 1)
  stop()
  expect(vi.getTimerCount()).toBe(0)
  target.dispatchEvent(new Event('visibilitychange'))
  expect(tick).toHaveBeenCalledTimes(resumed + 1)
})

test('opening a farm in a background tab starts no clock', () => {
  vi.useFakeTimers()
  const target = Object.assign(new EventTarget(), { hidden: true })
  const tick = vi.fn()
  const stop = startVisibleInterval(tick, 1000, target)
  expect(tick).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
  stop()
})

test('invalid timer bounds cannot turn into a busy browser interval', () => {
  const target = Object.assign(new EventTarget(), { hidden: false })
  for (const interval of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, 2_147_483_648])
    expect(() => startVisibleInterval(vi.fn(), interval, target)).toThrow(RangeError)
})

test('visible clocks stop when idle and catch up as soon as input returns', () => {
  vi.useFakeTimers()
  const target = Object.assign(new EventTarget(), { hidden: false })
  const tick = vi.fn()
  const stop = startVisibleInterval(tick, 1000, target)
  vi.advanceTimersByTime(360_000)
  expect(vi.getTimerCount()).toBe(0)
  const idleCalls = tick.mock.calls.length
  vi.advanceTimersByTime(60_000)
  expect(tick).toHaveBeenCalledTimes(idleCalls)
  target.dispatchEvent(new Event('pointerdown'))
  expect(tick).toHaveBeenCalledTimes(idleCalls + 1)
  stop()
  expect(vi.getTimerCount()).toBe(0)
})

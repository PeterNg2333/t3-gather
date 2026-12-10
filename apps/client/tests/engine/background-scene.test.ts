import { afterEach, expect, test, vi } from 'vitest'
import { mountBackgroundScene } from '@/engine/background-scene.helper.ts'

afterEach(() => vi.useRealTimers())

test('releases hidden scenes after the grace period and creates a fresh scene on return', () => {
  vi.useFakeTimers()
  const target = Object.assign(new EventTarget(), { hidden: false })
  const first = vi.fn()
  const second = vi.fn()
  const mount = vi.fn<() => () => void>().mockReturnValueOnce(first).mockReturnValue(second)
  const stop = mountBackgroundScene(mount, target)
  expect(mount).toHaveBeenCalledOnce()
  target.hidden = true
  target.dispatchEvent(new Event('visibilitychange'))
  vi.advanceTimersByTime(179_999)
  expect(first).not.toHaveBeenCalled()
  target.dispatchEvent(new Event('visibilitychange'))
  vi.advanceTimersByTime(1)
  expect(first).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
  target.hidden = false
  target.dispatchEvent(new Event('visibilitychange'))
  expect(mount).toHaveBeenCalledTimes(2)
  stop()
  stop()
  expect(second).toHaveBeenCalledOnce()
  target.dispatchEvent(new Event('visibilitychange'))
  expect(mount).toHaveBeenCalledTimes(2)
})

test('quick tab switches cancel disposal and restarting the grace period never leaks timers', () => {
  vi.useFakeTimers()
  const target = Object.assign(new EventTarget(), { hidden: false })
  const release = vi.fn()
  const mount = vi.fn(() => release)
  const stop = mountBackgroundScene(mount, target)
  target.hidden = true
  target.dispatchEvent(new Event('visibilitychange'))
  vi.advanceTimersByTime(30_000)
  target.hidden = false
  target.dispatchEvent(new Event('visibilitychange'))
  vi.advanceTimersByTime(180_000)
  expect(release).not.toHaveBeenCalled()
  expect(mount).toHaveBeenCalledOnce()
  target.hidden = true
  target.dispatchEvent(new Event('visibilitychange'))
  stop()
  expect(release).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

test('an initially hidden tab defers scene allocation until visible', () => {
  vi.useFakeTimers()
  const target = Object.assign(new EventTarget(), { hidden: true })
  const release = vi.fn()
  const mount = vi.fn(() => release)
  const stop = mountBackgroundScene(mount, target)
  vi.advanceTimersByTime(120_000)
  expect(mount).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
  target.hidden = false
  target.dispatchEvent(new Event('visibilitychange'))
  expect(mount).toHaveBeenCalledOnce()
  stop()
  expect(release).toHaveBeenCalledOnce()
})

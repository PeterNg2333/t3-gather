import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { SharedFeedRegistry } from '@/kernel/host/feed.registry.ts'
import type { FeedGate, FeedKey, FeedVisibility } from '@/kernel/ports/feed.port.ts'

const GRACE_MS = 60_000

const createTab = () => {
  let active = true
  const listeners = new Set<(next: boolean) => void>()
  const visibility: FeedVisibility = {
    isActive: () => active,
    onChange: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  return {
    visibility,
    listeners,
    set: (next: boolean) => {
      active = next
      listeners.forEach((listener) => listener(next))
    },
  }
}

const createSource = (id = 'doc:members/alice', gate?: FeedGate) => {
  const opens: { receive: (value: string) => void; fail: (error: Error) => void }[] = []
  const stop = vi.fn()
  const key: FeedKey<string> = {
    id,
    ...(gate ? { gate } : {}),
    open: (receive, fail) => {
      opens.push({ receive, fail })
      return stop
    },
  }
  return {
    key,
    stop,
    get opens() {
      return opens.length
    },
    emit: (value: string) => opens.at(-1)?.receive(value),
    fail: (error: Error) => opens.at(-1)?.fail(error),
  }
}

const flush = () => Promise.resolve()

let tab: ReturnType<typeof createTab>
let registry: SharedFeedRegistry

beforeEach(() => {
  vi.useFakeTimers()
  tab = createTab()
  registry = new SharedFeedRegistry({ visibility: tab.visibility })
})

afterEach(() => {
  registry.dispose()
  vi.useRealTimers()
})

describe('SharedFeedRegistry', () => {
  test('shares one listener between two watchers of the same id and replays the latest value', async () => {
    const source = createSource()
    const first = vi.fn()
    const second = vi.fn()
    const stopFirst = registry.watch(source.key, 'focus', first, vi.fn())
    source.emit('v1')
    const stopSecond = registry.watch(createSource().key, 'focus', second, vi.fn())
    expect(source.opens).toBe(1)
    expect(second).not.toHaveBeenCalled()
    await flush()
    expect(second).toHaveBeenCalledWith('v1')

    source.emit('v2')
    expect(first.mock.calls).toEqual([['v1'], ['v2']])
    expect(second.mock.calls).toEqual([['v1'], ['v2']])
    expect(registry.stats()).toEqual({ feeds: 1, listeners: 1, watchers: 2 })

    stopFirst()
    expect(source.stop).not.toHaveBeenCalled()
    stopSecond()
    expect(source.stop).toHaveBeenCalledTimes(1)
    expect(registry.stats()).toEqual({ feeds: 0, listeners: 0, watchers: 0 })
  })

  test('a late watcher does not get a stale replay after a fresh value already reached it', async () => {
    const source = createSource()
    registry.watch(source.key, 'focus', vi.fn(), vi.fn())
    source.emit('old')
    const late = vi.fn()
    registry.watch(source.key, 'focus', late, vi.fn())
    source.emit('new')
    await flush()
    expect(late.mock.calls).toEqual([['new']])
  })

  test('an event feed never replays old events to a late watcher', async () => {
    const source = createSource('rtdb:fx')
    const events: FeedKey<string> = { ...source.key, replay: 'none' }
    registry.watch(events, 'detect', vi.fn(), vi.fn())
    source.emit('shot')
    const late = vi.fn()
    registry.watch(events, 'detect', late, vi.fn())
    await flush()
    expect(late).not.toHaveBeenCalled()
  })

  test('keeps a view feed through 59 s of a hidden tab and detaches it after 61 s', () => {
    const source = createSource()
    registry.watch(source.key, 'view', vi.fn(), vi.fn())
    tab.set(false)
    vi.advanceTimersByTime(59_000)
    expect(source.stop).not.toHaveBeenCalled()
    tab.set(true)
    tab.set(false)
    vi.advanceTimersByTime(59_000)
    expect(source.stop).not.toHaveBeenCalled()
    vi.advanceTimersByTime(2_000)
    expect(source.stop).toHaveBeenCalledTimes(1)
    expect(registry.stats()).toEqual({ feeds: 1, listeners: 0, watchers: 1 })
  })

  test('reattaches and redelivers when the tab becomes visible again', () => {
    const source = createSource()
    const receive = vi.fn()
    registry.watch(source.key, 'detect', receive, vi.fn())
    source.emit('before')
    tab.set(false)
    vi.advanceTimersByTime(GRACE_MS + 1_000)
    expect(source.stop).toHaveBeenCalledTimes(1)

    tab.set(true)
    expect(source.opens).toBe(2)
    source.emit('after')
    expect(receive.mock.calls).toEqual([['before'], ['after']])
  })

  test('a focus watcher keeps the feed attached while hidden and a downgrade detaches it', () => {
    const source = createSource()
    const stopView = registry.watch(source.key, 'view', vi.fn(), vi.fn())
    tab.set(false)
    vi.advanceTimersByTime(GRACE_MS + 1_000)
    expect(source.opens).toBe(1)
    expect(source.stop).toHaveBeenCalledTimes(1)

    const stopFocus = registry.watch(source.key, 'focus', vi.fn(), vi.fn())
    expect(source.opens).toBe(2)
    stopFocus()
    expect(source.stop).toHaveBeenCalledTimes(2)
    expect(registry.stats().watchers).toBe(1)
    stopView()
    expect(registry.stats()).toEqual({ feeds: 0, listeners: 0, watchers: 0 })
  })

  test('a feed that starts while the tab is already hidden opens only inside the grace window', () => {
    tab.set(false)
    vi.advanceTimersByTime(GRACE_MS + 1_000)
    const source = createSource()
    registry.watch(source.key, 'view', vi.fn(), vi.fn())
    expect(source.opens).toBe(0)
    tab.set(true)
    expect(source.opens).toBe(1)
  })

  test('an area gate detaches the feed in the other area and outside any area', () => {
    const source = createSource('rtdb:interactions/default', { area: 'lobby' })
    registry.watch(source.key, 'detect', vi.fn(), vi.fn())
    expect(source.opens).toBe(0)
    registry.setArea('lobby')
    expect(source.opens).toBe(1)
    registry.setArea('game')
    expect(source.stop).toHaveBeenCalledTimes(1)
    registry.setArea('lobby')
    expect(source.opens).toBe(2)
    registry.setArea(null)
    expect(source.stop).toHaveBeenCalledTimes(2)
  })

  test('focus ignores the area gate', () => {
    const source = createSource('rtdb:aifxQuota/alice', { area: 'lobby' })
    registry.watch(source.key, 'focus', vi.fn(), vi.fn())
    registry.setArea('game')
    expect(source.opens).toBe(1)
    expect(source.stop).not.toHaveBeenCalled()
  })

  test('a close gate detaches at once when the tab hides, with no grace', () => {
    const source = createSource('rtdb:pos', { area: 'lobby', hidden: 'close' })
    registry.setArea('lobby')
    registry.watch(source.key, 'detect', vi.fn(), vi.fn())
    tab.set(false)
    expect(source.stop).toHaveBeenCalledTimes(1)
    tab.set(true)
    expect(source.opens).toBe(2)
  })

  test('sends one error to every watcher, then opens a fresh listener for the next watcher', () => {
    const source = createSource()
    const failures = [vi.fn(), vi.fn()]
    const stops = failures.map((fail) => registry.watch(source.key, 'focus', vi.fn(), fail))
    const denied = new Error('permission-denied')
    source.fail(denied)
    expect(failures[0]).toHaveBeenCalledWith(denied)
    expect(failures[1]).toHaveBeenCalledWith(denied)
    expect(source.stop).toHaveBeenCalledTimes(1)
    expect(registry.stats()).toEqual({ feeds: 0, listeners: 0, watchers: 0 })

    const next = registry.watch(source.key, 'focus', vi.fn(), vi.fn())
    stops.forEach((stop) => stop())
    expect(source.opens).toBe(2)
    expect(registry.stats()).toEqual({ feeds: 1, listeners: 1, watchers: 1 })
    next()
    expect(registry.stats().feeds).toBe(0)
  })

  test('a watcher that disposes another during delivery stops that delivery', () => {
    const source = createSource()
    const second = vi.fn()
    let stopSecond = () => {}
    registry.watch(source.key, 'focus', () => stopSecond(), vi.fn())
    stopSecond = registry.watch(source.key, 'focus', second, vi.fn())
    source.emit('v1')
    expect(second).not.toHaveBeenCalled()
  })

  test('sign-out disposes every listener, and later disposes and watches are safe no-ops', () => {
    const doc = createSource('doc:members/alice')
    const pos = createSource('rtdb:pos', { area: 'lobby', hidden: 'close' })
    registry.setArea('lobby')
    const stopDoc = registry.watch(doc.key, 'focus', vi.fn(), vi.fn())
    registry.watch(pos.key, 'detect', vi.fn(), vi.fn())
    registry.dispose()
    expect(doc.stop).toHaveBeenCalledTimes(1)
    expect(pos.stop).toHaveBeenCalledTimes(1)
    expect(registry.stats()).toEqual({ feeds: 0, listeners: 0, watchers: 0 })
    expect(tab.listeners.size).toBe(0)

    stopDoc()
    const late = createSource('doc:members/bob')
    registry.watch(late.key, 'focus', vi.fn(), vi.fn())()
    expect(late.opens).toBe(0)
    doc.emit('ignored')
    expect(doc.stop).toHaveBeenCalledTimes(1)
  })

  test('a disposed hidden registry never fires its grace timer', () => {
    const source = createSource()
    registry.watch(source.key, 'view', vi.fn(), vi.fn())
    tab.set(false)
    registry.dispose()
    vi.advanceTimersByTime(GRACE_MS * 2)
    expect(source.stop).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  test('a source that fails while opening reaches the watcher and leaves no listener', () => {
    const fail = vi.fn()
    const stop = vi.fn()
    const broken: FeedKey<string> = {
      id: 'doc:broken/1',
      open: (_receive, failed) => {
        failed(new Error('offline'))
        return stop
      },
    }
    registry.watch(broken, 'focus', vi.fn(), fail)
    expect(fail).toHaveBeenCalledTimes(1)
    expect(stop).toHaveBeenCalledTimes(1)
    expect(registry.stats()).toEqual({ feeds: 0, listeners: 0, watchers: 0 })
  })
})

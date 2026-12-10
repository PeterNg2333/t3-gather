import type { Database } from 'firebase/database'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { LiveAdapter } from '@/kernel/firebase/live.adapter.ts'
import { SharedFeedRegistry } from '@/kernel/host/feed.registry.ts'
import type { FeedVisibility } from '@/kernel/ports/feed.port.ts'

const firebase = vi.hoisted(() => {
  const sources: {
    path: string
    receive: (snapshot: unknown) => void
    stop: ReturnType<typeof vi.fn>
  }[] = []
  const disconnectRemove = vi.fn(async () => {})
  const disconnectCancel = vi.fn(async () => {})
  return {
    sources,
    ref: vi.fn((_database: unknown, path: string) => ({ path })),
    onValue: vi.fn((reference: { path: string }, receive: (snapshot: unknown) => void) => {
      const stop = vi.fn()
      sources.push({ path: reference.path, receive, stop })
      return stop
    }),
    onDisconnect: vi.fn(() => ({ remove: disconnectRemove, cancel: disconnectCancel })),
    set: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    serverTimestamp: vi.fn(() => ({ '.sv': 'timestamp' })),
    disconnectRemove,
    disconnectCancel,
  }
})

vi.mock('firebase/database', () => firebase)

const address = { gameId: 'action', roomId: 'main', channelId: 'cursor' }
const path = 'live/action/main/cursor'
const database = {} as unknown as Database

const emit = (values: Record<string, unknown>) => {
  const snapshot = {
    forEach: (visit: (child: { key: string; val(): unknown }) => void) => {
      for (const [key, value] of Object.entries(values)) visit({ key, val: () => value })
    },
  }
  for (const source of firebase.sources)
    if (source.path === path && source.stop.mock.calls.length === 0) source.receive(snapshot)
}

const tab = () => {
  let active = true
  const listeners = new Set<(active: boolean) => void>()
  const visibility: FeedVisibility = {
    isActive: () => active,
    onChange: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  return {
    visibility,
    set: (next: boolean) => {
      active = next
      for (const listener of listeners) listener(next)
    },
  }
}

let feeds: SharedFeedRegistry
let visibility: ReturnType<typeof tab>
let live: LiveAdapter

beforeEach(() => {
  vi.clearAllMocks()
  firebase.sources.splice(0)
  vi.useFakeTimers()
  visibility = tab()
  feeds = new SharedFeedRegistry({ visibility: visibility.visibility, hiddenGraceMs: 1000 })
  live = new LiveAdapter(database, 'alice', feeds)
})

afterEach(() => {
  feeds.dispose()
  vi.useRealTimers()
})

describe('LiveAdapter shared listeners', () => {
  test('shares one listener, replays all current members, diffs changes and releases each watcher', async () => {
    const first = live.open(address)
    const second = live.open(address)
    const receiveFirst = vi.fn()
    const receiveSecond = vi.fn()
    first.watch(receiveFirst, 'view')
    emit({ bob: { p: '1', t: 1 }, carol: { p: '2', t: 2 } })
    second.watch(receiveSecond, 'detect')
    await Promise.resolve()
    expect(firebase.onValue).toHaveBeenCalledOnce()
    expect(receiveSecond.mock.calls).toEqual(receiveFirst.mock.calls)
    expect(receiveSecond).toHaveBeenCalledTimes(2)
    emit({ bob: { p: '3', t: 3 } })
    expect(receiveSecond.mock.calls.slice(2)).toEqual([
      ['bob', { p: '3', t: 3 }],
      ['carol', null],
    ])
    expect(feeds.stats()).toEqual({ feeds: 1, listeners: 1, watchers: 2 })
    await first.close()
    expect(firebase.sources[0]?.stop).not.toHaveBeenCalled()
    await second.close()
    expect(firebase.sources[0]?.stop).toHaveBeenCalledOnce()
    expect(feeds.stats()).toEqual({ feeds: 0, listeners: 0, watchers: 0 })
  })

  test('applies hidden grace to view/detect, keeps focus, and restores changes after visibility returns', async () => {
    const line = live.open(address)
    const receive = vi.fn()
    line.watch(receive, 'view')
    line.watch(vi.fn(), 'detect')
    emit({ bob: { p: '1', t: 1 } })
    visibility.set(false)
    vi.advanceTimersByTime(999)
    expect(feeds.stats().listeners).toBe(1)
    vi.advanceTimersByTime(1)
    expect(feeds.stats().listeners).toBe(0)
    const stopFocus = line.watch(vi.fn(), 'focus')
    expect(feeds.stats().listeners).toBe(1)
    stopFocus()
    expect(feeds.stats().listeners).toBe(0)
    visibility.set(true)
    expect(feeds.stats().listeners).toBe(1)
    emit({})
    expect(receive).toHaveBeenLastCalledWith('bob', null)
    await line.close()
    expect(feeds.stats().watchers).toBe(0)
  })

  test('removes the owner payload and connection listener once and rejects reuse after close', async () => {
    const line = live.open(address)
    line.write('1')
    expect(firebase.set).toHaveBeenCalledWith(
      { path: `${path}/alice` },
      { p: '1', t: { '.sv': 'timestamp' } },
    )
    await line.close()
    await line.close()
    expect(firebase.sources[0]?.stop).toHaveBeenCalledOnce()
    expect(firebase.disconnectCancel).toHaveBeenCalledOnce()
    expect(firebase.remove).toHaveBeenCalledWith({ path: `${path}/alice` })
    line.write('2')
    line.watch(vi.fn(), 'focus')()
    expect(firebase.set).toHaveBeenCalledOnce()
    expect(feeds.stats().watchers).toBe(0)
  })
})

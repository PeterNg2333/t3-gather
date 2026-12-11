import type { Database, DatabaseReference, DataSnapshot } from 'firebase/database'
import type * as FirebaseDatabase from 'firebase/database'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { PresenceAdapter } from '@/kernel/firebase/presence.adapter.ts'
import { SharedFeedRegistry } from '@/kernel/host/feed.registry.ts'
import type { TabActivity } from '@/kernel/firebase/types.ts'

const fake = vi.hoisted(() => ({
  listeners: new Map<string, Set<(snapshot: DataSnapshot) => void>>(),
  opened: [] as string[],
  closed: [] as string[],
  arms: [] as string[],
  writes: [] as Readonly<Record<string, unknown>>[],
  barrier: null as Promise<void> | null,
}))

vi.mock('firebase/database', async (original) => ({
  ...(await original<typeof FirebaseDatabase>()),
  ref: vi.fn((_database: Database, path = '') => ({ toString: () => path })),
  onValue: vi.fn((target: DatabaseReference, receive: (snapshot: DataSnapshot) => void) => {
    const path = target.toString()
    fake.opened.push(path)
    const listeners = fake.listeners.get(path) ?? new Set()
    listeners.add(receive)
    fake.listeners.set(path, listeners)
    return () => {
      listeners.delete(receive)
      fake.closed.push(path)
    }
  }),
  onDisconnect: vi.fn((target: DatabaseReference) => ({
    remove: async () => {
      fake.arms.push(target.toString())
      await fake.barrier
    },
    set: async () => {
      fake.arms.push(target.toString())
      await fake.barrier
    },
    cancel: async () => {},
  })),
  update: vi.fn(async (_target: DatabaseReference, values: Readonly<Record<string, unknown>>) => {
    fake.writes.push(values)
  }),
  remove: vi.fn(async () => {}),
  serverTimestamp: () => ({ '.sv': 'timestamp' }),
}))

const deliver = (path: string, value: unknown): void => {
  const snapshot = { val: () => value } as DataSnapshot
  for (const receive of fake.listeners.get(path) ?? []) receive(snapshot)
}

const visible = () => {
  const listeners = new Set<(active: boolean) => void>()
  let active = true
  const tab: TabActivity = {
    isActive: () => active,
    onChange: (receive) => {
      listeners.add(receive)
      return () => listeners.delete(receive)
    },
  }
  return {
    tab,
    set: (next: boolean) => {
      active = next
      listeners.forEach((receive) => receive(next))
    },
  }
}

let presence: PresenceAdapter
let feeds: SharedFeedRegistry
let visibility: ReturnType<typeof visible>

beforeEach(() => {
  vi.useFakeTimers()
  fake.listeners.clear()
  fake.opened.length = 0
  fake.closed.length = 0
  fake.arms.length = 0
  fake.writes.length = 0
  fake.barrier = null
  visibility = visible()
  feeds = new SharedFeedRegistry({ visibility: visibility.tab, hiddenGraceMs: 30 })
  presence = new PresenceAdapter({} as Database, {
    uid: 'alice',
    tabId: 'tab-1',
    tab: visibility.tab,
    feeds,
  })
})

afterEach(async () => {
  fake.barrier = null
  await presence.stop()
  feeds.dispose()
  vi.useRealTimers()
})

describe('PresenceAdapter roster and detail lifecycle', () => {
  test('arms both disconnect removals before any publication and uses only the compact global feed', async () => {
    let release: (() => void) | undefined
    fake.barrier = new Promise<void>((resolve) => {
      release = resolve
    })
    presence.start()
    deliver('.info/connected', true)
    await presence.setLocation({ area: 'game', gameId: 'gomoku', roomId: 'main' })
    expect(fake.arms).toContain('status/alice/sessions/tab-1')
    expect(fake.arms).toContain('roster/alice/sessions/tab-1')
    expect(fake.writes).toHaveLength(0)
    expect(fake.opened).toContain('roster')
    expect(fake.opened).not.toContain('status')
    release?.()
    await vi.advanceTimersByTimeAsync(0)
    expect(fake.writes).toHaveLength(1)
    expect(fake.writes[0]).toMatchObject({
      'status/alice/sessions/tab-1': {
        location: { area: 'game', gameId: 'gomoku', roomId: 'main' },
      },
      'roster/alice/sessions/tab-1': {
        location: { area: 'game', gameId: 'gomoku', roomId: 'main' },
      },
    })
  })

  test('keeps activity in detailed status without changing the compact roster', async () => {
    presence.start({ area: 'game', gameId: 'qq-farm', roomId: 'team-farm' })
    deliver('.info/connected', true)
    await vi.advanceTimersByTimeAsync(0)
    fake.writes.length = 0
    await presence.setLocation({
      area: 'game',
      gameId: 'qq-farm',
      roomId: 'team-farm',
      activity: { action: 'plant', until: 9000 },
    })
    expect(Object.keys(fake.writes[0] ?? {})).toEqual(['status/alice/sessions/tab-1'])
    await presence.setT3Activity(true)
    expect(fake.writes[1]).toHaveProperty('roster/alice/sessions/tab-1')
    expect(fake.writes[1]?.['roster/alice/sessions/tab-1']).not.toHaveProperty('location.activity')
    deliver('.info/connected', false)
    deliver('.info/connected', true)
    await vi.advanceTimersByTimeAsync(0)
    expect(fake.writes.at(-1)?.['roster/alice/sessions/tab-1']).toMatchObject({ t3Active: true })
  })

  test('shares visible UID details and detaches on exit, hidden grace, final unsubscribe, and stop', async () => {
    presence.start()
    const first = vi.fn()
    const second = vi.fn()
    const stopFirst = presence.watchStatus('bob', first)
    const stopSecond = presence.watchStatus('bob', second)
    expect(fake.opened.filter((path) => path === 'status/bob')).toHaveLength(1)
    deliver('status/bob', { sessions: { tab: { location: { area: 'lobby' }, lastSeen: 1 } } })
    expect(first).toHaveBeenCalledOnce()
    expect(second).toHaveBeenCalledOnce()
    presence.setInGame(true)
    expect(fake.closed.filter((path) => path === 'status/bob')).toHaveLength(1)
    presence.setInGame(false)
    visibility.set(false)
    await vi.advanceTimersByTimeAsync(29)
    expect(fake.closed.filter((path) => path === 'status/bob')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(fake.closed.filter((path) => path === 'status/bob')).toHaveLength(2)
    visibility.set(true)
    stopFirst()
    expect(feeds.stats().listeners).toBe(1)
    stopSecond()
    expect(feeds.stats()).toEqual({ feeds: 0, listeners: 0, watchers: 0 })
    presence.watchStatus('bob', vi.fn())
    await presence.stop()
    expect(feeds.stats().listeners).toBe(0)
  })
})

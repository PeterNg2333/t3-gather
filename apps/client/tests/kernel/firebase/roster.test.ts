import { describe, expect, test, vi } from 'vitest'
import { buildCompactRoster } from '@/kernel/firebase/presence.helper.ts'
import { RosterDirectory, type LegacyRosterSource } from '@/kernel/firebase/roster.service.ts'
import type { Roster, RosterEntry } from '@/kernel/ports/presence.port.ts'

const online = (uid: string, t3Active = false): RosterEntry => ({
  uid,
  online: true,
  sessionCount: 1,
  location: { area: 'lobby' },
  lastSeen: 10,
  t3Active,
})

const user = (lastSeen = 10) => ({
  sessions: { tab: { location: { area: 'lobby' }, lastSeen } },
})

const setup = () => {
  const receive = new Map<string, (entry: RosterEntry | null) => void>()
  const stops = new Map<string, ReturnType<typeof vi.fn>>()
  const source = {
    watch: vi.fn<LegacyRosterSource['watch']>((uid, forward) => {
      receive.set(uid, forward)
      const stop = vi.fn()
      stops.set(uid, stop)
      return stop
    }),
  }
  const publish = vi.fn<(roster: Roster) => void>()
  const directory = new RosterDirectory(source, publish)
  return { source, receive, stops, publish, directory }
}

describe('compact roster', () => {
  test('aggregates every tab and rejects detailed activity in the compact channel', () => {
    const roster = buildCompactRoster({
      alice: {
        lastSeen: 3,
        sessions: {
          first: { location: { area: 'lobby' }, lastSeen: 5, t3Active: true },
          second: {
            location: { area: 'game', gameId: 'gomoku', roomId: 'main' },
            lastSeen: 7,
            t3Active: false,
          },
        },
      },
      bob: { lastSeen: 6 },
      invalid: {
        sessions: {
          tab: {
            location: {
              area: 'game',
              gameId: 'qq-farm',
              roomId: 'main',
              activity: { action: 'plant', until: 10 },
            },
            lastSeen: 8,
          },
        },
      },
    })
    expect(roster.alice).toMatchObject({
      online: true,
      sessionCount: 2,
      t3Active: true,
      lastSeen: 7,
      location: { area: 'game', gameId: 'gomoku', roomId: 'main' },
    })
    expect(roster.bob).toMatchObject({ online: false, sessionCount: 0, lastSeen: 6 })
    expect(roster.invalid).toBeUndefined()
  })

  test('waits for compact discovery and shares one listener per missing known member', () => {
    const { directory, source, publish, receive } = setup()
    directory.follow([
      { uid: 'modern', updatedAt: 1 },
      { uid: 'legacy', updatedAt: 2 },
    ])
    expect(source.watch).not.toHaveBeenCalled()
    directory.receiveCompact({ modern: user() })
    expect(source.watch.mock.calls.map(([uid]) => uid)).toEqual(['legacy'])
    receive.get('legacy')?.(online('legacy', true))
    expect(publish.mock.lastCall?.[0].legacy).toMatchObject({ online: true, t3Active: true })
    directory.receiveCompact({ modern: user(20) })
    directory.follow([
      { uid: 'modern', updatedAt: 1 },
      { uid: 'legacy', updatedAt: 2 },
    ])
    expect(source.watch).toHaveBeenCalledOnce()
    directory.dispose()
  })

  test('observes delayed legacy registration and reconnects without a new member revision', () => {
    const { directory, source, receive, stops, publish } = setup()
    directory.receiveCompact(null)
    directory.follow([{ uid: 'legacy', updatedAt: 1 }])
    receive.get('legacy')?.({
      ...online('legacy'),
      online: false,
      sessionCount: 0,
      location: null,
    })
    expect(publish.mock.lastCall?.[0].legacy?.lastSeen).toBe(10)
    expect(source.watch).toHaveBeenCalledOnce()
    directory.receiveCompact(null)
    directory.follow([{ uid: 'legacy', updatedAt: 1 }])
    expect(source.watch).toHaveBeenCalledOnce()
    receive.get('legacy')?.(online('legacy', true))
    expect(publish.mock.lastCall?.[0].legacy).toMatchObject({ online: true, t3Active: true })
    receive.get('legacy')?.({
      ...online('legacy'),
      online: false,
      sessionCount: 0,
      location: null,
      t3Active: false,
      lastSeen: 12,
    })
    expect(publish.mock.lastCall?.[0].legacy).toMatchObject({
      online: false,
      lastSeen: 12,
      t3Active: false,
    })
    expect(stops.get('legacy')).not.toHaveBeenCalled()
    receive.get('legacy')?.(online('legacy', true))
    expect(publish.mock.lastCall?.[0].legacy?.online).toBe(true)
    directory.receiveCompact({ legacy: user(15) })
    expect(stops.get('legacy')).toHaveBeenCalledOnce()
    expect(publish.mock.lastCall?.[0].legacy?.lastSeen).toBe(15)
    directory.dispose()
  })

  test('does not revive a released listener after modern takeover or member removal', () => {
    const { directory, receive, publish, stops } = setup()
    directory.receiveCompact(null)
    directory.follow([{ uid: 'late', updatedAt: 1 }])
    const complete = receive.get('late')
    directory.receiveCompact({ late: user(25) })
    complete?.(online('late'))
    expect(stops.get('late')).toHaveBeenCalledOnce()
    expect(publish.mock.lastCall?.[0].late?.lastSeen).toBe(25)
    directory.follow([{ uid: 'removed', updatedAt: 2 }])
    const removed = receive.get('removed')
    directory.follow([])
    removed?.(online('removed'))
    expect(stops.get('removed')).toHaveBeenCalledOnce()
    expect(publish.mock.lastCall?.[0].removed).toBeUndefined()
    directory.dispose()
  })

  test('finds an old-only session after modern disconnect without a member revision change', () => {
    const { directory, source, publish, receive } = setup()
    directory.follow([{ uid: 'alice', updatedAt: 1 }])
    directory.receiveCompact({ alice: user(20) })
    expect(source.watch).not.toHaveBeenCalled()
    directory.receiveCompact({ alice: { lastSeen: 25 } })
    expect(source.watch).toHaveBeenCalledOnce()
    receive.get('alice')?.(online('alice', true))
    expect(publish.mock.lastCall?.[0].alice).toMatchObject({ online: true, t3Active: true })
    receive.get('alice')?.({
      ...online('alice'),
      online: false,
      sessionCount: 0,
      location: null,
      lastSeen: 22,
    })
    expect(publish.mock.lastCall?.[0].alice).toMatchObject({ online: false, lastSeen: 25 })
    directory.dispose()
  })

  test('releases legacy listeners on member removal and on disposal', () => {
    const { directory, source, stops } = setup()
    directory.receiveCompact(null)
    directory.follow([
      { uid: 'alice', updatedAt: 1 },
      { uid: 'bob', updatedAt: 1 },
    ])
    expect(source.watch).toHaveBeenCalledTimes(2)
    directory.follow([{ uid: 'bob', updatedAt: 1 }])
    expect(stops.get('alice')).toHaveBeenCalledOnce()
    directory.dispose()
    expect(stops.get('bob')).toHaveBeenCalledOnce()
  })

  test('releases a synchronous initial replay when its observer disposes the directory', () => {
    const { directory, source, publish } = setup()
    const stop = vi.fn()
    source.watch.mockImplementation((uid, receive) => {
      receive(online(uid))
      return stop
    })
    publish.mockImplementation((roster) => {
      if (roster.alice?.online) directory.dispose()
    })
    directory.follow([
      { uid: 'alice', updatedAt: 1 },
      { uid: 'bob', updatedAt: 1 },
    ])
    directory.receiveCompact(null)
    expect(source.watch).toHaveBeenCalledOnce()
    expect(stop).toHaveBeenCalledOnce()
  })

  test('releases a synchronous initial listener when compact presence takes over', () => {
    const { directory, source, publish } = setup()
    const stop = vi.fn()
    source.watch.mockImplementation((uid, receive) => {
      receive(online(uid))
      directory.receiveCompact({ alice: user(30) })
      return stop
    })
    directory.follow([{ uid: 'alice', updatedAt: 1 }])
    directory.receiveCompact(null)
    expect(stop).toHaveBeenCalledOnce()
    expect(publish.mock.lastCall?.[0].alice?.lastSeen).toBe(30)
    directory.dispose()
  })
})

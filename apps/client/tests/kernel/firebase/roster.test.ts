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
    read: vi.fn<LegacyRosterSource['read']>(async () => null),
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

  test('waits for compact discovery and probes only missing member revisions once', async () => {
    const { directory, source, publish } = setup()
    source.read.mockResolvedValue(online('legacy', true))
    directory.follow([
      { uid: 'modern', updatedAt: 1 },
      { uid: 'legacy', updatedAt: 2 },
    ])
    expect(source.read).not.toHaveBeenCalled()
    directory.receiveCompact({ modern: user() })
    await vi.waitFor(() => expect(source.watch).toHaveBeenCalledOnce())
    expect(source.read.mock.calls).toEqual([['legacy']])
    expect(publish.mock.lastCall?.[0].legacy).toMatchObject({ online: true, t3Active: true })
    directory.receiveCompact({ modern: user(20) })
    directory.follow([
      { uid: 'modern', updatedAt: 1 },
      { uid: 'legacy', updatedAt: 2 },
    ])
    expect(source.read).toHaveBeenCalledOnce()
    directory.dispose()
  })

  test('discovers an initially offline legacy writer on member revision and retains reconnect', async () => {
    const { directory, source, receive, stops, publish } = setup()
    source.read.mockResolvedValue({
      ...online('legacy'),
      online: false,
      sessionCount: 0,
      location: null,
    })
    directory.receiveCompact(null)
    directory.follow([{ uid: 'legacy', updatedAt: 1 }])
    await vi.waitFor(() => expect(publish.mock.lastCall?.[0].legacy?.lastSeen).toBe(10))
    expect(source.watch).not.toHaveBeenCalled()
    directory.receiveCompact(null)
    directory.follow([{ uid: 'legacy', updatedAt: 1 }])
    expect(source.read).toHaveBeenCalledOnce()
    source.read.mockResolvedValue(online('legacy', true))
    directory.follow([{ uid: 'legacy', updatedAt: 2 }])
    await vi.waitFor(() => expect(source.watch).toHaveBeenCalledOnce())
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

  test('does not revive a stale probe after modern discovery or member removal', async () => {
    const { directory, source, publish } = setup()
    let complete: ((entry: RosterEntry) => void) | undefined
    source.read.mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve
        }),
    )
    directory.receiveCompact(null)
    directory.follow([{ uid: 'late', updatedAt: 1 }])
    directory.receiveCompact({ late: user(25) })
    complete?.(online('late'))
    await Promise.resolve()
    expect(source.watch).not.toHaveBeenCalled()
    expect(publish.mock.lastCall?.[0].late?.lastSeen).toBe(25)
    directory.follow([{ uid: 'removed', updatedAt: 2 }])
    directory.follow([])
    complete?.(online('removed'))
    await Promise.resolve()
    expect(source.watch).not.toHaveBeenCalled()
    directory.dispose()
  })

  test('finds an old-only return after a modern disconnect while retaining the newest offline time', async () => {
    const { directory, source, publish, receive } = setup()
    directory.follow([{ uid: 'alice', updatedAt: 1 }])
    directory.receiveCompact({ alice: user(20) })
    directory.receiveCompact({ alice: { lastSeen: 25 } })
    expect(source.read).not.toHaveBeenCalled()
    source.read.mockResolvedValue(online('alice', true))
    directory.follow([{ uid: 'alice', updatedAt: 2 }])
    await vi.waitFor(() => expect(source.watch).toHaveBeenCalledOnce())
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

  test('releases legacy listeners on member removal and on disposal', async () => {
    const { directory, source, stops } = setup()
    source.read.mockImplementation(async (uid) => online(uid))
    directory.receiveCompact(null)
    directory.follow([
      { uid: 'alice', updatedAt: 1 },
      { uid: 'bob', updatedAt: 1 },
    ])
    await vi.waitFor(() => expect(source.watch).toHaveBeenCalledTimes(2))
    directory.follow([{ uid: 'bob', updatedAt: 1 }])
    expect(stops.get('alice')).toHaveBeenCalledOnce()
    directory.dispose()
    expect(stops.get('bob')).toHaveBeenCalledOnce()
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  GameRoom,
  PeerLink,
  PeerOptions,
  PeerSession,
  ReceiveLink,
  ReceivePacket,
} from '@/kernel/sdk.ts'
import { DIRECT_GRACE_MS } from '@/plugins/games/water-balloon-arena/model/constants.ts'
import {
  ArenaSession,
  type OpenPeer,
  type SessionView,
} from '@/plugins/games/water-balloon-arena/session/arena-session.service.ts'

const CLOSED: PeerLink = { open: false, via: null }

const sharedRoom = () => {
  let state: unknown = null
  const listeners = new Set<(value: unknown) => void>()
  const roomFor = (uid: string): GameRoom<unknown> => ({
    subscribe: (receive) => {
      listeners.add(receive)
      receive(state)
      return () => listeners.delete(receive)
    },
    transact: async (change) => {
      state = change(state, {
        player: { uid, displayName: uid, avatar: { presetId: 'default' } },
        now: Date.now(),
      })
      for (const listener of [...listeners]) listener(state)
    },
  })
  return { roomFor }
}

const fakePeer = (role: PeerSession['role'], remotes: string[]) => {
  const links = new Map<string, PeerLink>()
  const linkWatchers = new Set<ReceiveLink>()
  const receivers = new Set<ReceivePacket>()
  const sent: [string, string][] = []
  const session: PeerSession = {
    role,
    remotes,
    send: (to, packet) => sent.push([to, packet]),
    broadcast: (packet) => sent.push(['*', packet]),
    watch: (receive) => {
      receivers.add(receive)
      return () => receivers.delete(receive)
    },
    watchLinks: (receive) => {
      linkWatchers.add(receive)
      return () => linkWatchers.delete(receive)
    },
    link: (uid) => links.get(uid) ?? CLOSED,
    close: vi.fn(async () => undefined),
  }
  const setLink = (uid: string, link: PeerLink) => {
    links.set(uid, link)
    for (const watcher of [...linkWatchers]) watcher(uid, link)
  }
  const push = (uid: string, packet: unknown) => {
    for (const receive of [...receivers]) receive(uid, packet)
  }
  return { session, setLink, push, sent }
}

const arena = () => {
  const room = sharedRoom()
  const peers = new Map<string, ReturnType<typeof fakePeer>>()
  const opened: [string, number, PeerOptions][] = []
  const player = (uid: string, open?: OpenPeer) => {
    let view: SessionView | null = null
    const openPeer: OpenPeer =
      open ??
      ((round, options) => {
        opened.push([uid, round, options])
        const role = options.host === uid ? 'host' : 'guest'
        const remotes =
          role === 'host' ? options.members.filter((member) => member !== uid) : [options.host]
        const peer = fakePeer(role, remotes)
        peers.set(uid, peer)
        return peer.session
      })
    const session = new ArenaSession(room.roomFor(uid), uid, (next) => (view = next), openPeer)
    return { session, view: () => view }
  }
  return { player, peers, opened }
}

const seatBoth = async (alice: ArenaSession, bob: ArenaSession) => {
  await alice.act('join')
  await bob.act('join')
  await alice.act('start')
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Water Balloon Arena peer session', () => {
  it('opens one kernel peer session per player and starts once direct links are open', async () => {
    const { player, peers, opened } = arena()
    const alice = player('alice')
    const bob = player('bob')
    await seatBoth(alice.session, bob.session)
    expect(alice.view()?.room?.phase).toBe('connecting')
    expect(opened).toEqual([
      ['alice', 1, { host: 'alice', members: ['alice', 'bob'] }],
      ['bob', 1, { host: 'alice', members: ['alice', 'bob'] }],
    ])
    expect(alice.view()?.room).not.toHaveProperty('signals')
    peers.get('alice')!.setLink('bob', { open: true, via: 'rtc' })
    await vi.waitFor(() => expect(alice.view()?.room?.phase).toBe('playing'))
    expect(opened).toHaveLength(2)
    alice.session.dispose()
    bob.session.dispose()
    expect(peers.get('alice')!.session.close).toHaveBeenCalledOnce()
  })

  it('waits for the direct link grace period before starting on the relay only', async () => {
    const { player, peers } = arena()
    const alice = player('alice')
    const bob = player('bob')
    await seatBoth(alice.session, bob.session)
    peers.get('alice')!.setLink('bob', { open: true, via: 'relay' })
    await vi.advanceTimersByTimeAsync(DIRECT_GRACE_MS - 1)
    expect(alice.view()?.room?.phase).toBe('connecting')
    await vi.advanceTimersByTimeAsync(1)
    expect(alice.view()?.room?.phase).toBe('playing')
    const frames = peers.get('alice')!.sent.filter(([to]) => to === '*')
    expect(frames.length).toBeGreaterThan(0)
    bob.session.send({ kind: 'move', direction: 'right' })
    expect(peers.get('bob')!.sent.at(-1)).toEqual(['alice', '{"kind":"move","direction":"right"}'])
    peers.get('bob')!.push('alice', frames.at(-1)![1])
    expect(bob.view()?.frame?.players.map(({ uid }) => uid)).toEqual(['alice', 'bob'])
    alice.session.dispose()
    bob.session.dispose()
  })

  it('shows a connection error when the kernel cannot open a peer session', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { player } = arena()
    const alice = player('alice', () => null)
    const bob = player('bob', () => {
      throw new Error('invalid members')
    })
    await seatBoth(alice.session, bob.session)
    expect(alice.view()?.connectionError).toBe(true)
    expect(bob.view()?.connectionError).toBe(true)
    alice.session.dispose()
    bob.session.dispose()
  })

  it('reports a lost link while connecting and closes the session on a new round', async () => {
    const { player, peers } = arena()
    const alice = player('alice')
    const bob = player('bob')
    await seatBoth(alice.session, bob.session)
    const guestPeer = peers.get('bob')!
    guestPeer.setLink('alice', { open: true, via: 'relay' })
    guestPeer.setLink('alice', CLOSED)
    expect(bob.view()?.connectionError).toBe(true)
    await vi.advanceTimersByTimeAsync(30_000)
    await alice.session.act('cancel')
    expect(guestPeer.session.close).toHaveBeenCalledOnce()
    alice.session.dispose()
    bob.session.dispose()
  })
})

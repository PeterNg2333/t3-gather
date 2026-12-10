import { afterEach, describe, expect, it, vi } from 'vitest'
import { createIdentity, seal, sharedKey, unseal } from '@/kernel/host/peer-crypto.helper.ts'
import { openPeerSession, type ConnectPeer } from '@/kernel/host/peer-session.service.ts'
import type { PeerLink, PeerSession } from '@/kernel/ports/peer.port.ts'
import { connectionOf, createRelayHub, fakeConnect } from './peer.fixture.ts'

const SIGNAL = 'arena~room~1~sig'
const DATA = 'arena~room~1~net'
const ICE: RTCConfiguration = { iceServers: [{ urls: 'stun:stun.example.test:3478' }] }

const pair = (connect: ConnectPeer, members = ['alice', 'bob']) => {
  const hub = createRelayHub()
  const open = (me: string) => {
    const links: [string, PeerLink][] = []
    const packets: [string, unknown][] = []
    const connections: RTCPeerConnection[] = []
    const session = openPeerSession(me, { host: 'alice', members }, () => ({
      signal: hub.open(SIGNAL, me),
      data: hub.open(DATA, me),
      ice: ICE,
      connect: (config) => {
        const connection = connect(config)
        connections.push(connection)
        return connection
      },
    }))
    session.watchLinks((uid, link) => links.push([uid, link]))
    session.watch((uid, packet) => packets.push([uid, packet]))
    return { session, links, packets, connections }
  }
  return { hub, open }
}

const viaOf = (session: PeerSession, uid: string) => session.link(uid).via

afterEach(() => vi.restoreAllMocks())

describe('kernel peer sessions', () => {
  it('opens over the relay first, switches to WebRTC, and routes packets in a star', async () => {
    const { hub, open } = pair(fakeConnect)
    const host = open('alice')
    const guest = open('bob')
    expect(host.session.role).toBe('host')
    expect(guest.session.role).toBe('guest')
    expect(host.session.remotes).toEqual(['bob'])
    expect(guest.session.remotes).toEqual(['alice'])
    expect(host.links[0]).toEqual(['bob', { open: true, via: 'relay' }])
    await vi.waitFor(() => expect(viaOf(host.session, 'bob')).toBe('rtc'))
    expect(viaOf(guest.session, 'alice')).toBe('rtc')
    expect(guest.links.map(([, link]) => link.via)).toEqual(['relay', 'rtc'])
    expect(connectionOf(host.connections[0]!).config).toBe(ICE)
    const relayed = hub.messages(DATA).length
    guest.session.send('alice', 'input-1')
    guest.session.send('carol', 'ignored')
    host.session.broadcast('frame-1', false)
    expect(host.packets).toEqual([['bob', 'input-1']])
    expect(guest.packets).toEqual([['alice', 'frame-1']])
    expect(hub.messages(DATA).length).toBe(relayed)
    expect(hub.messages(SIGNAL).join('')).not.toContain('fake-connection')
  })

  it('keeps the session on the relay when WebRTC cannot start', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { open } = pair(() => {
      throw new Error('WebRTC is not available')
    })
    const host = open('alice')
    const guest = open('bob')
    await vi.waitFor(() => expect(warn).toHaveBeenCalled())
    expect(host.session.link('bob')).toEqual({ open: true, via: 'relay' })
    expect(guest.session.link('alice')).toEqual({ open: true, via: 'relay' })
    guest.session.send('alice', 'input-1')
    host.session.broadcast('frame-1', true)
    expect(host.packets).toEqual([['bob', 'input-1']])
    expect(guest.packets).toEqual([['alice', 'frame-1']])
    expect(host.links.every(([, link]) => link.open)).toBe(true)
  })

  it('falls back to the relay without a closed event when an open WebRTC link fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { open } = pair(fakeConnect)
    const host = open('alice')
    const guest = open('bob')
    await vi.waitFor(() => expect(viaOf(guest.session, 'alice')).toBe('rtc'))
    connectionOf(guest.connections[0]!).fail()
    expect(guest.session.link('alice')).toEqual({ open: true, via: 'relay' })
    expect(host.session.link('bob')).toEqual({ open: true, via: 'relay' })
    expect([...host.links, ...guest.links].every(([, link]) => link.open)).toBe(true)
    guest.session.send('alice', 'after-failure')
    expect(host.packets).toEqual([['bob', 'after-failure']])
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(guest.connections).toHaveLength(1)
  })

  it('reports a remote as closed when it leaves and removes its relay nodes', async () => {
    const { hub, open } = pair(fakeConnect)
    const host = open('alice')
    const guest = open('bob')
    await vi.waitFor(() => expect(viaOf(host.session, 'bob')).toBe('rtc'))
    await guest.session.close()
    await guest.session.close()
    expect(host.session.link('bob')).toEqual({ open: false, via: null })
    expect(host.links.at(-1)).toEqual(['bob', { open: false, via: null }])
    expect([...hub.nodes.keys()].filter((key) => key.endsWith('/bob'))).toEqual([])
    expect(guest.session.link('alice')).toEqual({ open: false, via: null })
    guest.session.send('alice', 'late')
    host.session.broadcast('late-frame', true)
    expect(host.packets).toEqual([])
    expect(guest.packets).toEqual([])
  })

  it('ignores outsiders, malformed signals, and packets after a watcher stops', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { hub, open } = pair(fakeConnect, ['alice', 'bob', 'carol'])
    const host = open('alice')
    const outsider = hub.open(DATA, 'mallory')
    outsider.send('alice', JSON.stringify({ s: 1, p: ['forged'] }))
    const signals = hub.open(SIGNAL, 'bob')
    signals.send('alice', 'not json')
    signals.send('alice', JSON.stringify({ v: 1, k: 'short', o: 'x'.repeat(40) }))
    expect(host.packets).toEqual([])
    expect(host.connections).toHaveLength(0)
    const packets: unknown[] = []
    const stop = host.session.watch((_uid, packet) => packets.push(packet))
    stop()
    const guest = open('bob')
    guest.session.send('alice', 'input')
    expect(packets).toEqual([])
    expect(host.session.link('carol')).toEqual({ open: false, via: null })
  })

  it('rejects member lists that do not include the host and the player', () => {
    const transports = vi.fn()
    const bad = [
      { host: 'alice', members: ['alice'] },
      { host: 'alice', members: ['bob', 'carol'] },
      { host: 'carol', members: ['alice', 'bob'] },
      { host: 'alice', members: ['alice', 'alice'] },
      { host: 'alice', members: Array.from({ length: 9 }, (_, index) => `u${index}`) },
    ]
    for (const options of bad) {
      expect(() => openPeerSession('alice', options, transports)).toThrow('member list')
    }
    expect(transports).not.toHaveBeenCalled()
  })

  it('seals connection descriptions so other team members cannot read them', async () => {
    const [a, b, outsider] = await Promise.all([
      createIdentity(),
      createIdentity(),
      createIdentity(),
    ])
    const encrypted = await seal('test description', await sharedKey(a.secret, b.publicKey))
    expect(encrypted).not.toContain('test description')
    await expect(unseal(encrypted, await sharedKey(b.secret, a.publicKey))).resolves.toBe(
      'test description',
    )
    await expect(unseal(encrypted, await sharedKey(outsider.secret, a.publicKey))).rejects.toThrow()
  })
})

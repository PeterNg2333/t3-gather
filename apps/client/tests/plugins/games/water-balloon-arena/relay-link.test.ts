import { describe, expect, it, vi } from 'vitest'
import type { ReceiveRelay, RelayChannel } from '@/kernel/sdk.ts'
import { PeerMesh } from '@/plugins/games/water-balloon-arena/session/peer-mesh.service.ts'
import { RelayLinks } from '@/plugins/games/water-balloon-arena/session/relay-link.service.ts'

const fakeChannel = () => {
  const sent: { to: string; packet: { s: number; p: string[] } }[] = []
  let receive: ReceiveRelay = () => undefined
  const channel: RelayChannel = {
    send: (to, message) => sent.push({ to, packet: JSON.parse(message) }),
    watch: (listener) => {
      receive = listener
      return () => {
        receive = () => undefined
      }
    },
    close: vi.fn(() => Promise.resolve()),
  }
  const deliver = (from: string, packet: unknown) =>
    receive(from, packet === null ? null : JSON.stringify(packet))
  return { channel, sent, deliver, raw: (from: string, text: string) => receive(from, text) }
}

const linksWith = () => {
  const fake = fakeChannel()
  const events = { opened: vi.fn(), closed: vi.fn(), message: vi.fn() }
  return { ...fake, events, links: new RelayLinks(fake.channel, events) }
}

describe('arena relay links', () => {
  it('sends one empty hello per remote and opens on the first packet from it', () => {
    const { links, sent, deliver, events } = linksWith()
    links.connect('bob')
    links.connect('bob')
    expect(sent).toEqual([{ to: 'bob', packet: { s: 0, p: [] } }])
    expect(links.isOpen('bob')).toBe(false)
    deliver('bob', { s: 0, p: [] })
    expect(links.isOpen('bob')).toBe(true)
    expect(events.opened).toHaveBeenCalledOnce()
    expect(events.message).not.toHaveBeenCalled()
  })

  it('keeps a bounded window of recent packets and ignores unknown remotes', () => {
    const { links, sent } = linksWith()
    links.send('carol', 'ignored', 8)
    links.connect('bob')
    for (const item of ['a', 'b', 'c']) links.send('bob', item, 2)
    links.send('bob', 'latest', 1)
    expect(sent.map(({ packet }) => packet)).toEqual([
      { s: 0, p: [] },
      { s: 1, p: ['a'] },
      { s: 2, p: ['a', 'b'] },
      { s: 3, p: ['b', 'c'] },
      { s: 4, p: ['latest'] },
    ])
    links.send('bob', 'x', 50)
    expect(sent.at(-1)?.packet.p.length).toBeLessThanOrEqual(8)
  })

  it('delivers each sequence once, in order, and recovers skipped packets from the window', () => {
    const { links, deliver, events } = linksWith()
    links.connect('bob')
    deliver('bob', { s: 0, p: [] })
    deliver('bob', { s: 1, p: ['one'] })
    deliver('bob', { s: 3, p: ['one', 'two', 'three'] })
    deliver('bob', { s: 3, p: ['one', 'two', 'three'] })
    deliver('bob', { s: 2, p: ['one', 'two'] })
    expect(events.message.mock.calls).toEqual([
      ['bob', 'one'],
      ['bob', 'two'],
      ['bob', 'three'],
    ])
  })

  it('delivers only the newest packets when the first contact arrives late', () => {
    const { deliver, events } = linksWith()
    deliver('bob', { s: 5, p: ['four', 'five'] })
    expect(events.opened).toHaveBeenCalledOnce()
    expect(events.message.mock.calls).toEqual([
      ['bob', 'four'],
      ['bob', 'five'],
    ])
  })

  it('ignores malformed packets and closes only remotes that were open', () => {
    const { links, deliver, raw, events } = linksWith()
    raw('bob', 'not json')
    deliver('bob', { s: -1, p: [] })
    deliver('bob', { s: 1, p: Array.from({ length: 9 }, () => 'x') })
    deliver('mallory', null)
    expect(links.isOpen('bob')).toBe(false)
    expect(events.closed).not.toHaveBeenCalled()
    deliver('bob', { s: 0, p: [] })
    deliver('bob', null)
    expect(links.isOpen('bob')).toBe(false)
    expect(events.closed).toHaveBeenCalledWith('bob')
  })

  it('stops listening and closes the channel', async () => {
    const { links, channel, deliver, events } = linksWith()
    await links.close()
    deliver('bob', { s: 0, p: [] })
    expect(channel.close).toHaveBeenCalledOnce()
    expect(events.opened).not.toHaveBeenCalled()
  })
})

describe('arena peer mesh relay fallback', () => {
  const meshWith = (channel: RelayChannel | null) => {
    const events = { opened: vi.fn(), closed: vi.fn(), message: vi.fn() }
    const openRelay = vi.fn(() => channel)
    const mesh = new PeerMesh(events, { iceServers: [], openRelay })
    return { mesh, events, openRelay }
  }

  it('opens a remote through the relay and sends inputs and frames over it', () => {
    const fake = fakeChannel()
    const { mesh, events, openRelay } = meshWith(fake.channel)
    mesh.relayTo('bob', 7)
    mesh.relayTo('bob', 7)
    expect(openRelay).toHaveBeenCalledOnce()
    expect(openRelay).toHaveBeenCalledWith(7)
    expect(mesh.size).toBe(1)
    expect(mesh.isOpen('bob')).toBe(false)
    fake.deliver('bob', { s: 0, p: [] })
    expect(events.opened).toHaveBeenCalledWith('bob', 7, 'relay')
    expect(mesh.isOpen('bob')).toBe(true)
    mesh.send('bob', 'input-1')
    mesh.send('bob', 'input-2')
    mesh.broadcast('frame-1', false)
    expect(fake.sent.map(({ packet }) => packet.p)).toEqual([
      [],
      ['input-1'],
      ['input-1', 'input-2'],
      ['frame-1'],
    ])
    fake.deliver('bob', { s: 1, p: ['hello host'] })
    expect(events.message).toHaveBeenCalledWith('bob', 7, 'hello host')
  })

  it('reports a relay remote as closed when its sender node disappears', () => {
    const fake = fakeChannel()
    const { mesh, events } = meshWith(fake.channel)
    mesh.relayTo('bob', 1)
    fake.deliver('bob', { s: 0, p: [] })
    fake.deliver('bob', null)
    expect(events.closed).toHaveBeenCalledWith('bob', 1)
    expect(mesh.isOpen('bob')).toBe(false)
  })

  it('works without a relay and opens a new relay after close', async () => {
    const { mesh, openRelay } = meshWith(null)
    mesh.relayTo('bob', 1)
    mesh.send('bob', 'dropped')
    expect(mesh.size).toBe(0)
    expect(openRelay).toHaveBeenCalledOnce()

    const fake = fakeChannel()
    const second = meshWith(fake.channel)
    second.mesh.relayTo('bob', 1)
    second.mesh.close()
    await Promise.resolve()
    expect(fake.channel.close).toHaveBeenCalledOnce()
    second.mesh.relayTo('bob', 2)
    expect(second.openRelay).toHaveBeenLastCalledWith(2)
  })
})

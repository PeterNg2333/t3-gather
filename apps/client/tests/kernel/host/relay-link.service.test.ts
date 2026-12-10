import { describe, expect, it, vi } from 'vitest'
import { RelayLinks } from '@/kernel/host/relay-link.service.ts'
import type { ReceiveRelay, RelayChannel } from '@/kernel/ports/relay.port.ts'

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

describe('kernel relay links', () => {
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

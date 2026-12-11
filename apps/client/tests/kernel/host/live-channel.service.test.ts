import * as z from 'zod/mini'
import { describe, expect, it, vi } from 'vitest'
import { openLiveChannel } from '@/kernel/host/live-channel.service.ts'
import type { LiveChannelSpec, LiveLine, ReceiveLiveRecord } from '@/kernel/ports/live.port.ts'

const emote = z.object({ kind: z.enum(['wave', 'cheer']) })
type Emote = z.infer<typeof emote>

const spec = (changes: Partial<LiveChannelSpec<Emote>> = {}): LiveChannelSpec<Emote> => ({
  id: 'emote',
  schema: emote,
  maxChars: 64,
  minIntervalMs: 200,
  scope: 'room',
  ...changes,
})

const fakeLine = () => {
  let receive: ReceiveLiveRecord = () => undefined
  const line: LiveLine & { writes: string[] } = {
    writes: [],
    write: (payload) => line.writes.push(payload),
    watch: (listener) => {
      receive = listener
      return () => {
        receive = () => undefined
      }
    },
    close: vi.fn(async () => undefined),
  }
  return { line, push: (uid: string, record: unknown) => receive(uid, record) }
}

const channelWith = (changes: Partial<LiveChannelSpec<Emote>> = {}) => {
  let now = 1000
  const fake = fakeLine()
  const channel = openLiveChannel(
    spec(changes),
    () => fake.line,
    () => now,
  )
  return { ...fake, channel, advance: (ms: number) => (now += ms) }
}

describe('kernel live channels', () => {
  it('publishes valid values and enforces the channel interval on the client', () => {
    const { channel, line, advance } = channelWith()
    expect(channel.publish({ kind: 'wave' })).toBe(true)
    advance(199)
    expect(channel.publish({ kind: 'cheer' })).toBe(false)
    advance(1)
    expect(channel.publish({ kind: 'cheer' })).toBe(true)
    expect(line.writes).toEqual(['{"kind":"wave"}', '{"kind":"cheer"}'])
  })

  it('never publishes faster than the kernel floor above the 100 ms server rule', () => {
    const { channel, line, advance } = channelWith({ minIntervalMs: 0 })
    expect(channel.publish({ kind: 'wave' })).toBe(true)
    advance(124)
    expect(channel.publish({ kind: 'wave' })).toBe(false)
    advance(1)
    expect(channel.publish({ kind: 'wave' })).toBe(true)
    expect(line.writes).toHaveLength(2)
  })

  it('rejects values that fail the schema or exceed the channel size', () => {
    const { channel, line } = channelWith({ maxChars: 15 })
    expect(channel.publish({ kind: 'dance' } as unknown as Emote)).toBe(false)
    expect(channel.publish({ kind: 'cheer' })).toBe(false)
    expect(channel.publish({ kind: 'wave' })).toBe(true)
    expect(line.writes).toEqual(['{"kind":"wave"}'])
  })

  it('delivers only values that pass the envelope and channel schema', () => {
    const { channel, line, push } = channelWith()
    const watch = vi.spyOn(line, 'watch')
    const receive = vi.fn()
    channel.watch(receive, 'view')
    expect(watch).toHaveBeenCalledWith(expect.any(Function), 'view')
    push('bob', { p: '{"kind":"wave"}', t: 5 })
    push('bob', { p: 'not json', t: 5 })
    push('bob', { p: '{"kind":"dance"}', t: 5 })
    push('bob', { p: '{"kind":"wave"}' })
    push('bob', { p: 42, t: 5 })
    push('bob', { p: `{"kind":"wave","x":"${'x'.repeat(80)}"}`, t: 5 })
    push('bob', 'raw')
    push('bob', null)
    expect(receive.mock.calls).toEqual([
      ['bob', { kind: 'wave' }],
      ['bob', null],
    ])
  })

  it('stops publishing and delivering after close', async () => {
    const { channel, line, push } = channelWith()
    const receive = vi.fn()
    channel.watch(receive, 'focus')
    await channel.close()
    await channel.close()
    expect(line.close).toHaveBeenCalledOnce()
    expect(channel.publish({ kind: 'wave' })).toBe(false)
    push('bob', { p: '{"kind":"wave"}', t: 5 })
    expect(receive).not.toHaveBeenCalled()
    const watch = vi.spyOn(line, 'watch')
    channel.watch(receive, 'view')()
    expect(watch).not.toHaveBeenCalled()
  })

  it('rejects invalid channel specs before opening a line', () => {
    const open = vi.fn(() => fakeLine().line)
    const invalid = [
      spec({ id: 'Bad Id' }),
      spec({ id: '' }),
      spec({ maxChars: 0 }),
      spec({ maxChars: 1025 }),
      spec({ maxChars: 1.5 }),
      spec({ minIntervalMs: -1 }),
      spec({ minIntervalMs: Number.NaN }),
      { ...spec(), scope: 'arbitrary' } as unknown as LiveChannelSpec<Emote>,
    ]
    for (const value of invalid) expect(() => openLiveChannel(value, open)).toThrow()
    expect(open).not.toHaveBeenCalled()
    expect(() => openLiveChannel(spec({ maxChars: 1024 }), open)).not.toThrow()
  })
})

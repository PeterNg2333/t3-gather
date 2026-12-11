import * as z from 'zod/mini'
import type { RelayChannel } from '@/kernel/ports/relay.port.ts'
import type { Dispose } from '@/shared/types.ts'

const MAX_WINDOW = 8

const packetSchema = z.object({
  s: z.int().check(z.gte(0)),
  p: z.array(z.string()).check(z.maxLength(MAX_WINDOW)),
})

interface RelayEvents {
  opened(remoteUid: string): void
  closed(remoteUid: string): void
  message(remoteUid: string, data: string): void
}

class RelayLinks {
  private readonly outbox = new Map<string, { seq: number; items: string[] }>()
  private readonly delivered = new Map<string, number>()
  private readonly stop: Dispose

  constructor(
    private readonly channel: RelayChannel,
    private readonly events: RelayEvents,
  ) {
    this.stop = channel.watch((remoteUid, message) => this.receive(remoteUid, message))
  }

  remotes() {
    return [...this.outbox.keys()]
  }

  isOpen(remoteUid: string) {
    return this.delivered.has(remoteUid)
  }

  connect(remoteUid: string) {
    if (this.outbox.has(remoteUid)) return
    this.outbox.set(remoteUid, { seq: 0, items: [] })
    this.channel.send(remoteUid, JSON.stringify({ s: 0, p: [] }))
  }

  send(remoteUid: string, data: string, keep: number) {
    const box = this.outbox.get(remoteUid)
    if (!box) return
    box.seq += 1
    box.items = [...box.items, data].slice(-Math.min(keep, MAX_WINDOW))
    this.channel.send(remoteUid, JSON.stringify({ s: box.seq, p: box.items }))
  }

  close() {
    this.stop()
    this.outbox.clear()
    this.delivered.clear()
    return this.channel.close()
  }

  private receive(remoteUid: string, message: string | null) {
    if (message === null) {
      if (this.delivered.delete(remoteUid)) this.events.closed(remoteUid)
      return
    }
    let packet: z.infer<typeof packetSchema> | undefined
    try {
      packet = z.safeParse(packetSchema, JSON.parse(message)).data
    } catch {
      return
    }
    const seen = this.delivered.get(remoteUid)
    if (!packet || (seen !== undefined && packet.s <= seen)) return
    this.delivered.set(remoteUid, packet.s)
    if (seen === undefined) this.events.opened(remoteUid)
    const fresh = packet.s - (seen ?? 0)
    for (const data of packet.p.slice(Math.max(0, packet.p.length - fresh))) {
      this.events.message(remoteUid, data)
    }
  }
}

export { RelayLinks }

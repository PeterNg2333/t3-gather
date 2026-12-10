import * as z from 'zod/mini'
import { LIVE_CONFIG } from '@/kernel/constants.ts'
import type { Interest } from '@/kernel/ports/feed.port.ts'
import type {
  LiveChannel,
  LiveChannelSpec,
  LiveLine,
  ReceiveLive,
} from '@/kernel/ports/live.port.ts'
import type { Dispose } from '@/shared/types.ts'

const recordSchema = z.object({
  p: z.string().check(z.maxLength(LIVE_CONFIG.maxChars)),
  t: z.number(),
})

const validSpec = <TValue>(spec: LiveChannelSpec<TValue>) =>
  LIVE_CONFIG.channelIdPattern.test(spec.id) &&
  Number.isInteger(spec.maxChars) &&
  spec.maxChars >= 1 &&
  spec.maxChars <= LIVE_CONFIG.maxChars &&
  Number.isFinite(spec.minIntervalMs) &&
  spec.minIntervalMs >= 0 &&
  (spec.scope === 'room' || spec.scope === 'global')

const parseJson = (payload: string): unknown => {
  try {
    return JSON.parse(payload) as unknown
  } catch {
    return undefined
  }
}

class KernelLiveChannel<TValue> implements LiveChannel<TValue> {
  private readonly intervalMs: number
  private lastPublish: number | null = null
  private closed = false

  constructor(
    private readonly line: LiveLine,
    private readonly spec: LiveChannelSpec<TValue>,
    private readonly clock: () => number,
  ) {
    this.intervalMs = Math.max(spec.minIntervalMs, LIVE_CONFIG.clientIntervalMs)
  }

  publish(value: TValue): boolean {
    const now = this.clock()
    if (this.closed || (this.lastPublish !== null && now - this.lastPublish < this.intervalMs)) {
      return false
    }
    if (!z.safeParse(this.spec.schema, value).success) return false
    const payload = JSON.stringify(value)
    if (payload.length > this.spec.maxChars) return false
    this.lastPublish = now
    this.line.write(payload)
    return true
  }

  watch(receive: ReceiveLive<TValue>, interest: Interest): Dispose {
    if (this.closed) return () => undefined
    return this.line.watch((uid, record) => {
      if (this.closed) return
      if (record === null) {
        receive(uid, null)
        return
      }
      const value = this.read(record)
      if (value.ok) receive(uid, value.data)
    }, interest)
  }

  async close(): Promise<void> {
    if (this.closed) return
    this.closed = true
    await this.line.close()
  }

  private read(record: unknown): { ok: true; data: TValue } | { ok: false } {
    const envelope = z.safeParse(recordSchema, record)
    if (!envelope.success || envelope.data.p.length > this.spec.maxChars) return { ok: false }
    const result = z.safeParse(this.spec.schema, parseJson(envelope.data.p))
    return result.success ? { ok: true, data: result.data } : { ok: false }
  }
}

const openLiveChannel = <TValue>(
  spec: LiveChannelSpec<TValue>,
  open: () => LiveLine,
  clock: () => number = () => performance.now(),
): LiveChannel<TValue> => {
  if (!validSpec(spec)) throw new Error(`Invalid live channel: ${spec.id}`)
  return new KernelLiveChannel(open(), spec, clock)
}

export { openLiveChannel }

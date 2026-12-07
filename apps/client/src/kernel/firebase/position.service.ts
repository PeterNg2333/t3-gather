import { PRESENCE_SYNC } from '@/kernel/firebase/constants.ts'
import { isSameMotion, quantizeSample } from '@/kernel/firebase/presence.helper.ts'
import { Throttler } from '@/shared/helpers/index.ts'
import type { Dispose, PositionSample } from '@/shared/types.ts'

class PositionPublisher {
  private readonly clock: () => number
  private readonly throttler: Throttler<[PositionSample]>
  private lastSample: PositionSample | null = null
  private enabled = false

  constructor(write: (sample: PositionSample) => void, clock: () => number) {
    this.clock = clock
    this.throttler = new Throttler(write, PRESENCE_SYNC.positionIntervalMs)
  }

  publish(sample: PositionSample): void {
    if (!this.enabled) {
      return
    }
    const next = quantizeSample(sample, this.clock())
    const last = this.lastSample
    if (last && isSameMotion(last, next)) {
      return
    }
    this.lastSample = next
    if (last && last.f === next.f && last.m === next.m && last.action === next.action) {
      this.throttler.call(next)
      return
    }
    this.throttler.callNow(next)
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled
    if (!enabled) {
      this.throttler.cancel()
      this.lastSample = null
    }
  }
}

class GatedFeed<TArgs extends unknown[]> {
  private readonly attach: (receive: (...args: TArgs) => void) => Dispose
  private readonly listeners = new Set<(...args: TArgs) => void>()
  private detach: Dispose | null = null
  private open = false

  constructor(attach: (receive: (...args: TArgs) => void) => Dispose) {
    this.attach = attach
  }

  get isAttached(): boolean {
    return this.detach !== null
  }

  watch(receive: (...args: TArgs) => void): Dispose {
    this.listeners.add(receive)
    this.sync()
    return () => {
      this.listeners.delete(receive)
      this.sync()
    }
  }

  setOpen(open: boolean): void {
    this.open = open
    this.sync()
  }

  private sync(): void {
    const wanted = this.open && this.listeners.size > 0
    if (wanted && this.detach === null) {
      this.detach = this.attach((...args) =>
        this.listeners.forEach((listener) => listener(...args)),
      )
    }
    if (!wanted && this.detach !== null) {
      this.detach()
      this.detach = null
    }
  }
}

export { GatedFeed, PositionPublisher }

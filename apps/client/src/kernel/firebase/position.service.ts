import { PRESENCE_SYNC } from '@/kernel/firebase/constants.ts'
import { isSameMotion, quantizeSample } from '@/kernel/firebase/presence.helper.ts'
import type { FeedGate, FeedKey, FeedRegistry, Interest } from '@/kernel/ports/feed.port.ts'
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

const LOBBY_FEED_GATE: FeedGate = { area: 'lobby', hidden: 'close' }

const ignoreFailure = (): void => {}

class LobbyFeed<TArgs extends unknown[]> {
  private readonly key: FeedKey<TArgs>

  constructor(
    private readonly feeds: FeedRegistry,
    private readonly interest: Interest,
    id: string,
    attach: (receive: (...args: TArgs) => void) => Dispose,
  ) {
    this.key = {
      id: `rtdb:${id}`,
      gate: LOBBY_FEED_GATE,
      replay: 'none',
      open: (deliver) => attach((...args) => deliver(args)),
    }
  }

  watch(receive: (...args: TArgs) => void): Dispose {
    return this.feeds.watch(this.key, this.interest, (args) => receive(...args), ignoreFailure)
  }
}

export { LobbyFeed, PositionPublisher }

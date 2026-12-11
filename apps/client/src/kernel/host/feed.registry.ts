import { FEED_SYNC } from '@/kernel/constants.ts'
import type {
  FeedArea,
  FeedKey,
  FeedRegistry,
  FeedStats,
  FeedVisibility,
  Interest,
} from '@/kernel/ports/feed.port.ts'
import type { Dispose } from '@/shared/types.ts'

interface FeedWatcher {
  interest: Interest
  receive: (value: unknown) => void
  fail: (error: Error) => void
  primed: boolean
}

interface FeedEntry {
  key: FeedKey<unknown>
  watchers: Set<FeedWatcher>
  detach: Dispose | null
  latest: { value: unknown } | null
}

interface FeedRegistryOptions {
  visibility?: FeedVisibility
  hiddenGraceMs?: number
}

const ALWAYS_VISIBLE: FeedVisibility = { isActive: () => true, onChange: () => () => {} }

const INTEREST_RANK: Readonly<Record<Interest, number>> = { view: 0, detect: 1, focus: 2 }

class SharedFeedRegistry implements FeedRegistry {
  private readonly entries = new Map<string, FeedEntry>()
  private readonly graceMs: number
  private readonly stopVisibility: Dispose
  private area: FeedArea | null = null
  private visible: boolean
  private graceExpired = false
  private graceTimer: ReturnType<typeof setTimeout> | null = null
  private disposed = false

  constructor({
    visibility = ALWAYS_VISIBLE,
    hiddenGraceMs = FEED_SYNC.hiddenGraceMs,
  }: FeedRegistryOptions = {}) {
    this.graceMs = hiddenGraceMs
    this.visible = visibility.isActive()
    this.stopVisibility = visibility.onChange((active) => this.setVisible(active))
    if (!this.visible) this.startGrace()
  }

  watch<TValue>(
    key: FeedKey<TValue>,
    interest: Interest,
    receive: (value: TValue) => void,
    fail: (error: Error) => void,
  ): Dispose {
    if (this.disposed) return () => {}
    const entry = this.entryFor(key)
    const watcher: FeedWatcher = {
      interest,
      receive: (value) => receive(value as TValue),
      fail,
      primed: false,
    }
    entry.watchers.add(watcher)
    this.sync(entry)
    this.replay(entry, watcher)
    let watching = true
    return () => {
      if (!watching) return
      watching = false
      entry.watchers.delete(watcher)
      this.sync(entry)
    }
  }

  setArea(area: FeedArea | null): void {
    if (area === this.area) return
    this.area = area
    this.syncAll()
  }

  stats(): FeedStats {
    let listeners = 0
    let watchers = 0
    for (const entry of this.entries.values()) {
      listeners += entry.detach ? 1 : 0
      watchers += entry.watchers.size
    }
    return { feeds: this.entries.size, listeners, watchers }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.stopVisibility()
    this.stopGrace()
    for (const entry of this.entries.values()) {
      entry.watchers.clear()
      this.close(entry)
    }
    this.entries.clear()
  }

  private entryFor<TValue>(key: FeedKey<TValue>): FeedEntry {
    const found = this.entries.get(key.id)
    if (found) return found
    const entry: FeedEntry = { key, watchers: new Set(), detach: null, latest: null }
    this.entries.set(key.id, entry)
    return entry
  }

  private interestOf(entry: FeedEntry): Interest {
    let highest: Interest = 'view'
    for (const { interest } of entry.watchers)
      if (INTEREST_RANK[interest] > INTEREST_RANK[highest]) highest = interest
    return highest
  }

  private allows(entry: FeedEntry): boolean {
    if (this.interestOf(entry) === 'focus') return true
    const { area, hidden = 'grace' } = entry.key.gate ?? {}
    const inArea = area === undefined || area === this.area
    const shown = this.visible || (hidden === 'grace' && !this.graceExpired)
    return inArea && shown
  }

  private sync(entry: FeedEntry): void {
    const wanted = !this.disposed && entry.watchers.size > 0 && this.allows(entry)
    if (wanted && entry.detach === null) this.attach(entry)
    if (!wanted && entry.detach !== null) this.close(entry)
    if (entry.watchers.size === 0) this.forget(entry)
  }

  private syncAll(): void {
    for (const entry of [...this.entries.values()]) this.sync(entry)
  }

  private attach(entry: FeedEntry): void {
    let live = true
    let stop: Dispose | null = null
    entry.detach = () => {
      live = false
      stop?.()
    }
    const opened = entry.key.open(
      (value) => {
        if (live) this.deliver(entry, value)
      },
      (error) => {
        if (live) this.fail(entry, error)
      },
    )
    if (live) stop = opened
    else opened()
  }

  private deliver(entry: FeedEntry, value: unknown): void {
    if (entry.key.replay !== 'none') entry.latest = { value }
    for (const watcher of [...entry.watchers]) {
      if (!entry.watchers.has(watcher)) continue
      watcher.primed = true
      watcher.receive(value)
    }
  }

  private replay(entry: FeedEntry, watcher: FeedWatcher): void {
    if (!entry.latest) return
    queueMicrotask(() => {
      const latest = entry.latest
      if (watcher.primed || !latest || !entry.watchers.has(watcher)) return
      watcher.primed = true
      watcher.receive(latest.value)
    })
  }

  private fail(entry: FeedEntry, error: Error): void {
    const watchers = [...entry.watchers]
    entry.watchers.clear()
    this.close(entry)
    this.forget(entry)
    watchers.forEach((watcher) => watcher.fail(error))
  }

  private close(entry: FeedEntry): void {
    const detach = entry.detach
    entry.detach = null
    entry.latest = null
    detach?.()
  }

  private forget(entry: FeedEntry): void {
    if (this.entries.get(entry.key.id) === entry) this.entries.delete(entry.key.id)
  }

  private setVisible(active: boolean): void {
    if (this.disposed || active === this.visible) return
    this.visible = active
    this.stopGrace()
    if (!active) this.startGrace()
    this.syncAll()
  }

  private startGrace(): void {
    this.graceTimer = setTimeout(() => {
      this.graceTimer = null
      this.graceExpired = true
      this.syncAll()
    }, this.graceMs)
  }

  private stopGrace(): void {
    if (this.graceTimer !== null) clearTimeout(this.graceTimer)
    this.graceTimer = null
    this.graceExpired = false
  }
}

export { SharedFeedRegistry }
export type { FeedRegistryOptions }

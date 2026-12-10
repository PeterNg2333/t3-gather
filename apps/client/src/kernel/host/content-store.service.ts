import { ContentDisk } from '@/kernel/host/content-disk.service.ts'
import { ContentQueue } from '@/kernel/host/content-queue.service.ts'
import type {
  ContentKey,
  ContentKind,
  ContentPriority,
  ContentStore,
} from '@/kernel/ports/content.port.ts'

interface MemoryEntry {
  kind: string
  value: unknown
  bytes: number
}

interface ContentStoreOptions {
  memoryBytes?: number
  diskBytes?: number
  disk?: ContentDisk
  channel?: BroadcastChannel | null
  queue?: ContentQueue<unknown>
}

const CONTENT_STORE = {
  memoryBytes: 8 * 1024 * 1024,
  diskBytes: 64 * 1024 * 1024,
  channel: 't3-personal-appearance-cache',
  setting: 't3-personal-appearance-cache-enabled',
  actions: ['clear-all', 'disable-all', 'clear-account'],
} as const

class DeviceContentStore implements ContentStore {
  private readonly memory = new Map<string, MemoryEntry>()
  private readonly running = new Map<string, Promise<unknown>>()
  private readonly memoryLimit: number
  private readonly disk: ContentDisk
  private readonly channel: BroadcastChannel | null
  private readonly queue: ContentQueue<unknown>
  private memoryBytes = 0
  private generation = 0

  constructor(options: ContentStoreOptions = {}) {
    this.memoryLimit = options.memoryBytes ?? CONTENT_STORE.memoryBytes
    this.disk = options.disk ?? new ContentDisk(options.diskBytes ?? CONTENT_STORE.diskBytes)
    this.queue = options.queue ?? new ContentQueue<unknown>()
    this.channel =
      options.channel !== undefined
        ? options.channel
        : typeof BroadcastChannel === 'undefined'
          ? null
          : new BroadcastChannel(CONTENT_STORE.channel)
    this.channel?.addEventListener('message', (event: MessageEvent<unknown>) => {
      const message = event.data
      if (
        typeof message !== 'object' ||
        message === null ||
        !('action' in message) ||
        !CONTENT_STORE.actions.some((action) => action === message.action)
      )
        return
      this.generation += 1
      this.disk.invalidate()
      this.clearMemory()
    })
  }

  enabled(): boolean {
    try {
      return globalThis.localStorage?.getItem(CONTENT_STORE.setting) !== 'false'
    } catch {
      return true
    }
  }

  async setEnabled(enabled: boolean): Promise<void> {
    if (enabled && !(await this.disk.available()))
      throw new Error('Device storage is not available in this browser.')
    globalThis.localStorage?.setItem(CONTENT_STORE.setting, String(enabled))
    if (enabled) return
    this.generation += 1
    this.channel?.postMessage({ action: 'disable-all' })
    await this.disk.clear()
  }

  async clear(): Promise<void> {
    this.generation += 1
    this.clearMemory()
    this.channel?.postMessage({ action: 'clear-all' })
    await this.disk.clear().catch(() => undefined)
  }

  usageBytes(): Promise<number | null> {
    return this.disk.usageBytes()
  }

  dispose(): void {
    this.generation += 1
    this.disk.invalidate()
    this.clearMemory()
    this.channel?.close()
  }

  load<TValue>(
    key: ContentKey,
    kind: ContentKind<TValue>,
    fetch: () => Promise<TValue | null>,
    priority: ContentPriority,
  ): Promise<TValue | null> {
    const cached = this.memory.get(key)
    if (cached?.kind === kind.name) {
      this.memory.delete(key)
      this.memory.set(key, cached)
      return Promise.resolve(cached.value as TValue)
    }
    const running = this.running.get(key)
    if (running) {
      this.queue.promote(key, priority)
      return running as Promise<TValue | null>
    }
    const request = this.resolve(key, kind, fetch, priority).finally(() => this.running.delete(key))
    this.running.set(key, request)
    return request
  }

  private async resolve<TValue>(
    key: ContentKey,
    kind: ContentKind<TValue>,
    fetch: () => Promise<TValue | null>,
    priority: ContentPriority,
  ): Promise<TValue | null> {
    const generation = this.generation
    const stored = await this.readDisk(key, kind)
    if (stored !== null) {
      if (generation === this.generation) this.remember(key, kind.name, stored.value, stored.bytes)
      return stored.value
    }
    const value = (await this.queue.load(key, priority, fetch)) as TValue | null
    if (value === null || generation !== this.generation) return value
    const blob = kind.encode(value)
    if (blob.size <= 0 || blob.size > kind.maxBytes) return value
    this.remember(key, kind.name, value, blob.size)
    if (this.enabled())
      void this.disk
        .write(key, kind.name, blob, () => generation === this.generation && this.enabled())
        .catch(() => undefined)
    return value
  }

  private async readDisk<TValue>(
    key: ContentKey,
    kind: ContentKind<TValue>,
  ): Promise<{ value: TValue; bytes: number } | null> {
    if (!this.enabled()) return null
    const blob = await this.disk.read(key, kind.name).catch(() => null)
    if (!blob) return null
    const value = blob.size <= kind.maxBytes ? await kind.decode(blob) : null
    if (value === null) {
      void this.disk.remove(key).catch(() => undefined)
      return null
    }
    void this.disk.touch(key).catch(() => undefined)
    return { value, bytes: blob.size }
  }

  private remember(key: string, kind: string, value: unknown, bytes: number): void {
    const previous = this.memory.get(key)
    if (previous) this.memoryBytes -= previous.bytes
    this.memory.delete(key)
    if (bytes > this.memoryLimit) return
    this.memory.set(key, { kind, value, bytes })
    this.memoryBytes += bytes
    for (const [oldest, entry] of this.memory) {
      if (this.memoryBytes <= this.memoryLimit) break
      this.memory.delete(oldest)
      this.memoryBytes -= entry.bytes
    }
  }

  private clearMemory(): void {
    this.memory.clear()
    this.memoryBytes = 0
  }
}

export { CONTENT_STORE, DeviceContentStore }
export type { ContentStoreOptions }

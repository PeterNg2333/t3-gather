import { persist, type PersistStorage } from 'zustand/middleware'
import { createStore, type StoreApi } from 'zustand/vanilla'
import { fxStorage } from './browser-storage.helper.ts'

interface SpecCacheState {
  entries: Record<string, unknown>
  order: string[]
}

interface SpecCacheOptions<TSpec> {
  name: string
  limit: number
  parse: (value: unknown) => TSpec | null
  storage?: PersistStorage<SpecCacheState>
}

class SpecCache<TSpec> {
  private readonly store: StoreApi<SpecCacheState>
  private readonly pending = new Map<string, Promise<TSpec | null>>()

  constructor(private readonly options: SpecCacheOptions<TSpec>) {
    this.store = createStore<SpecCacheState>()(
      persist((): SpecCacheState => ({ entries: {}, order: [] }), {
        name: options.name,
        version: 1,
        storage: options.storage ?? fxStorage<SpecCacheState>(),
      }),
    )
  }

  peek(key: string): TSpec | null {
    const raw = this.store.getState().entries[key]
    return raw === undefined ? null : this.options.parse(raw)
  }

  load(key: string, fetch: () => Promise<unknown>): Promise<TSpec | null> {
    const cached = this.peek(key)
    if (cached) return Promise.resolve(cached)
    const running = this.pending.get(key)
    if (running) return running
    const request = fetch()
      .then((raw) => {
        const spec = raw === null || raw === undefined ? null : this.options.parse(raw)
        if (spec) this.put(key, spec)
        return spec
      })
      .catch(() => null)
      .finally(() => this.pending.delete(key))
    this.pending.set(key, request)
    return request
  }

  forget(): void {
    this.pending.clear()
  }

  private put(key: string, spec: TSpec): void {
    this.store.setState(({ entries, order }) => {
      const nextOrder = [...order.filter((item) => item !== key), key].slice(-this.options.limit)
      const kept = new Set(nextOrder)
      return {
        entries: Object.fromEntries(
          Object.entries({ ...entries, [key]: spec }).filter(([item]) => kept.has(item)),
        ),
        order: nextOrder,
      }
    })
  }
}

export { SpecCache }
export type { SpecCacheOptions, SpecCacheState }

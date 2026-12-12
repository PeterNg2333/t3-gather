import { describe, expect, test, vi } from 'vitest'
import {
  resetAllClientCache,
  type CacheStorageLike,
  type IndexedDbLike,
  type StorageLike,
} from '@/ui/cache-reset.helper.ts'

const createMemoryStorage = (
  initial: Record<string, string> = {},
): StorageLike & {
  snapshot(): Record<string, string>
} => {
  const entries = new Map<string, string>(Object.entries(initial))
  return {
    get length() {
      return entries.size
    },
    key: (index: number) => [...entries.keys()][index] ?? null,
    removeItem: (key: string) => {
      entries.delete(key)
    },
    snapshot: () => Object.fromEntries(entries),
  }
}

const createFakeIndexedDb = (
  options: {
    discovered?: Array<{ name?: string }>
    databasesError?: Error
    outcome?: 'success' | 'error' | 'blocked' | 'hang'
  } = {},
) => {
  const deleted: string[] = []
  const factory: IndexedDbLike = {
    ...(options.discovered !== undefined || options.databasesError
      ? {
          databases: async () => {
            if (options.databasesError) throw options.databasesError
            return options.discovered ?? []
          },
        }
      : {}),
    deleteDatabase: (name: string) => {
      deleted.push(name)
      const request = {} as IDBOpenDBRequest
      const outcome = options.outcome ?? 'success'
      if (outcome !== 'hang') {
        queueMicrotask(() => {
          if (outcome === 'success') request.onsuccess?.(new Event('success'))
          else if (outcome === 'error') request.onerror?.(new Event('error'))
          else if (outcome === 'blocked')
            request.onblocked?.(new Event('blocked') as IDBVersionChangeEvent)
        })
      }
      return request
    },
  }
  return { factory, deleted }
}

const createFakeCaches = (initial: string[] = []) => {
  const names = new Set(initial)
  const caches: CacheStorageLike = {
    keys: async () => [...names],
    delete: async (name: string) => names.delete(name),
  }
  return { caches, remaining: () => [...names] }
}

describe('resetAllClientCache', () => {
  test('clears RTDB failure flags, app storage, non-auth IndexedDBs, and CacheStorage while preserving Firebase Auth', async () => {
    const order: string[] = []
    const localStorage = createMemoryStorage({
      'firebase:previous_websocket_failure': 'true',
      'firebase:host:t3-gather-daddc576-default-rtdb.asia-southeast1.firebasedatabase.app':
        's-apse1b-nss-205.asia-southeast1.firebasedatabase.app',
      't3-gather:skin': 'dev-night',
      'gather:fx-effects': '{"state":{}}',
      'firebase:authUser:key:[DEFAULT]': '{"uid":"u1"}',
      'firebase:redirectUser:key:[DEFAULT]': '{}',
      'firebase:pendingRedirect:key:[DEFAULT]': '1',
    })
    const sessionStorage = createMemoryStorage({
      'qq-farm:visit': '{"ownerId":"alice"}',
      'firebase:authUser:key:[DEFAULT]': '{"uid":"u1"}',
    })
    const { factory, deleted } = createFakeIndexedDb({
      discovered: [
        { name: 'firebaseLocalStorageDb' },
        { name: 'firestore/[DEFAULT]/t3-gather/main' },
        { name: 't3-personal-appearance-cache' },
      ],
    })
    const { caches, remaining } = createFakeCaches(['assets-v1', 'runtime-v2'])
    const reload = vi.fn(() => {
      order.push('reload')
    })

    await resetAllClientCache({
      clearBackendCache: async () => {
        order.push('backend')
        expect(localStorage.snapshot()['firebase:previous_websocket_failure']).toBe('true')
      },
      localStorage,
      sessionStorage,
      indexedDB: factory,
      caches,
      reload,
    })

    expect(order).toEqual(['backend', 'reload'])
    expect(localStorage.snapshot()).toEqual({
      'firebase:authUser:key:[DEFAULT]': '{"uid":"u1"}',
      'firebase:redirectUser:key:[DEFAULT]': '{}',
      'firebase:pendingRedirect:key:[DEFAULT]': '1',
    })
    expect(sessionStorage.snapshot()).toEqual({
      'firebase:authUser:key:[DEFAULT]': '{"uid":"u1"}',
    })
    expect(deleted).toEqual(
      expect.arrayContaining([
        't3-personal-appearance-cache',
        't3-gather-creator',
        'firestore/[DEFAULT]/t3-gather/main',
      ]),
    )
    expect(deleted).not.toContain('firebaseLocalStorageDb')
    expect(remaining()).toEqual([])
    expect(reload).toHaveBeenCalledTimes(1)
  })

  test('deletes known databases when indexedDB.databases is absent or throws', async () => {
    const missingDatabases = createFakeIndexedDb()
    const failingDatabases = createFakeIndexedDb({
      databasesError: new Error('SecurityError'),
    })
    const reload = vi.fn()

    await resetAllClientCache({
      localStorage: null,
      sessionStorage: null,
      indexedDB: missingDatabases.factory,
      caches: null,
      reload,
    })
    await resetAllClientCache({
      localStorage: null,
      sessionStorage: null,
      indexedDB: failingDatabases.factory,
      caches: null,
      reload,
    })

    expect(missingDatabases.deleted).toEqual(['t3-personal-appearance-cache', 't3-gather-creator'])
    expect(failingDatabases.deleted).toEqual(['t3-personal-appearance-cache', 't3-gather-creator'])
    expect(reload).toHaveBeenCalledTimes(2)
  })

  test('never hangs on blocked or stalled IndexedDB deletion and tolerates storage permission errors', async () => {
    const blocked = createFakeIndexedDb({ outcome: 'blocked' })
    const stalled = createFakeIndexedDb({ outcome: 'hang' })
    const throwingStorage: StorageLike = {
      get length(): number {
        throw new Error('SecurityError')
      },
      key: () => {
        throw new Error('SecurityError')
      },
      removeItem: () => {
        throw new Error('SecurityError')
      },
    }
    const throwingCaches: CacheStorageLike = {
      keys: async () => {
        throw new Error('SecurityError')
      },
      delete: async () => false,
    }
    const reload = vi.fn()

    await resetAllClientCache({
      clearBackendCache: async () => {
        throw new Error('Backend failed')
      },
      localStorage: throwingStorage,
      sessionStorage: throwingStorage,
      indexedDB: blocked.factory,
      caches: throwingCaches,
      reload,
      deleteTimeoutMs: 20,
    })
    await resetAllClientCache({
      localStorage: null,
      sessionStorage: null,
      indexedDB: stalled.factory,
      caches: null,
      reload,
      deleteTimeoutMs: 20,
    })

    expect(reload).toHaveBeenCalledTimes(2)
  })
})

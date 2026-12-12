const AUTH_STORAGE_PREFIXES = [
  'firebase:authUser:',
  'firebase:redirectUser:',
  'firebase:pendingRedirect:',
] as const

const AUTH_INDEXED_DBS = new Set<string>(['firebaseLocalStorageDb'])

const KNOWN_CACHE_DBS = ['t3-personal-appearance-cache', 't3-gather-creator'] as const

const DELETE_DB_TIMEOUT_MS = 1500

type StorageLike = Pick<Storage, 'length' | 'key' | 'removeItem'>

type IndexedDbLike = Pick<IDBFactory, 'deleteDatabase'> & {
  databases?: () => Promise<Array<{ name?: string }>>
}

type CacheStorageLike = Pick<CacheStorage, 'keys' | 'delete'>

interface ResetCacheOptions {
  clearBackendCache?: () => Promise<void>
  localStorage?: StorageLike | null
  sessionStorage?: StorageLike | null
  indexedDB?: IndexedDbLike | null
  caches?: CacheStorageLike | null
  reload?: () => void
  deleteTimeoutMs?: number
}

const isAuthStorageKey = (key: string): boolean =>
  AUTH_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))

const clearWebStorage = (storage: StorageLike | null | undefined): void => {
  if (!storage) return
  try {
    const keys: string[] = []
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index)
      if (key !== null && !isAuthStorageKey(key)) keys.push(key)
    }
    for (const key of keys) storage.removeItem(key)
  } catch {
    return
  }
}

const deleteIndexedDb = (factory: IndexedDbLike, name: string, timeoutMs: number): Promise<void> =>
  new Promise((resolve) => {
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(finish, timeoutMs)
    try {
      const request = factory.deleteDatabase(name)
      request.onsuccess = finish
      request.onerror = finish
      request.onblocked = finish
    } catch {
      finish()
    }
  })

const clearIndexedDbs = async (
  factory: IndexedDbLike | null | undefined,
  timeoutMs: number,
): Promise<void> => {
  if (!factory) return
  const names = new Set<string>(KNOWN_CACHE_DBS)
  if (typeof factory.databases === 'function') {
    try {
      const discovered = await factory.databases()
      for (const entry of discovered) {
        if (entry.name && !AUTH_INDEXED_DBS.has(entry.name)) names.add(entry.name)
      }
    } catch {
      void 0
    }
  }
  await Promise.all([...names].map((name) => deleteIndexedDb(factory, name, timeoutMs)))
}

const clearCacheStorage = async (
  cacheStorage: CacheStorageLike | null | undefined,
): Promise<void> => {
  if (!cacheStorage) return
  try {
    const names = await cacheStorage.keys()
    await Promise.allSettled(names.map((name) => cacheStorage.delete(name)))
  } catch {
    return
  }
}

const readBrowserGlobal = <TValue>(read: () => TValue | undefined): TValue | null => {
  try {
    return read() ?? null
  } catch {
    return null
  }
}

const resetAllClientCache = async (options: ResetCacheOptions = {}): Promise<void> => {
  const local =
    options.localStorage !== undefined
      ? options.localStorage
      : readBrowserGlobal(() => globalThis.localStorage)
  const session =
    options.sessionStorage !== undefined
      ? options.sessionStorage
      : readBrowserGlobal(() => globalThis.sessionStorage)
  const idb =
    options.indexedDB !== undefined
      ? options.indexedDB
      : readBrowserGlobal(() => globalThis.indexedDB)
  const cacheStorage =
    options.caches !== undefined ? options.caches : readBrowserGlobal(() => globalThis.caches)
  const reload =
    options.reload ??
    (() => {
      globalThis.location?.reload()
    })
  const timeoutMs = options.deleteTimeoutMs ?? DELETE_DB_TIMEOUT_MS

  if (options.clearBackendCache) {
    try {
      await options.clearBackendCache()
    } catch {
      void 0
    }
  }

  clearWebStorage(local)
  clearWebStorage(session)
  await Promise.allSettled([clearIndexedDbs(idb, timeoutMs), clearCacheStorage(cacheStorage)])
  reload()
}

export { resetAllClientCache }
export type { CacheStorageLike, IndexedDbLike, ResetCacheOptions, StorageLike }

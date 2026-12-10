interface ContentMeta {
  key: string
  kind: string
  bytes: number
  lastUsed: number
}

interface ContentBlob {
  key: string
  blob: Blob
}

const CONTENT_DISK = {
  name: 't3-personal-appearance-cache',
  version: 2,
  meta: 'meta',
  blobs: 'blobs',
  legacy: 'payloads',
} as const

const requestResult = <TValue>(request: IDBRequest<TValue>): Promise<TValue> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

const transactionDone = (transaction: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })

const isMeta = (value: unknown): value is ContentMeta =>
  typeof value === 'object' &&
  value !== null &&
  'key' in value &&
  typeof value.key === 'string' &&
  'kind' in value &&
  typeof value.kind === 'string' &&
  'bytes' in value &&
  typeof value.bytes === 'number' &&
  Number.isFinite(value.bytes) &&
  'lastUsed' in value &&
  typeof value.lastUsed === 'number'

class ContentDisk {
  private tasks: Promise<void> = Promise.resolve()

  constructor(
    private readonly limitBytes: number,
    private readonly factory: () => IDBFactory | null = () =>
      typeof indexedDB === 'undefined' ? null : indexedDB,
  ) {}

  async available(): Promise<boolean> {
    const database = await this.open().catch(() => null)
    database?.close()
    return database !== null
  }

  async read(key: string, kind: string): Promise<Blob | null> {
    const database = await this.open()
    if (!database) return null
    try {
      const transaction = database.transaction([CONTENT_DISK.meta, CONTENT_DISK.blobs], 'readonly')
      const [meta, stored] = await Promise.all([
        requestResult(transaction.objectStore(CONTENT_DISK.meta).get(key)),
        requestResult(transaction.objectStore(CONTENT_DISK.blobs).get(key)),
      ])
      await transactionDone(transaction)
      const blob: unknown =
        typeof stored === 'object' && stored !== null && 'blob' in stored ? stored.blob : null
      if (!isMeta(meta) || !(blob instanceof Blob) || meta.kind !== kind) return null
      return blob.size === meta.bytes ? blob : null
    } finally {
      database.close()
    }
  }

  touch(key: string): Promise<void> {
    return this.enqueue(async (database) => {
      const transaction = database.transaction(CONTENT_DISK.meta, 'readwrite')
      const store = transaction.objectStore(CONTENT_DISK.meta)
      const meta: unknown = await requestResult(store.get(key))
      if (isMeta(meta)) store.put({ ...meta, lastUsed: Date.now() })
      await transactionDone(transaction)
    })
  }

  write(key: string, kind: string, blob: Blob, still: () => boolean): Promise<void> {
    return this.enqueue(async (database) => {
      if (!still()) return
      const transaction = database.transaction([CONTENT_DISK.meta, CONTENT_DISK.blobs], 'readwrite')
      const metaStore = transaction.objectStore(CONTENT_DISK.meta)
      const blobStore = transaction.objectStore(CONTENT_DISK.blobs)
      const now = Date.now()
      metaStore.put({ key, kind, bytes: blob.size, lastUsed: now } satisfies ContentMeta)
      blobStore.put({ key, blob } satisfies ContentBlob)
      const rows: unknown[] = await requestResult(metaStore.getAll())
      const metas = rows.filter(isMeta)
      let total = metas.reduce((sum, meta) => sum + meta.bytes, 0)
      for (const meta of metas.sort((left, right) => left.lastUsed - right.lastUsed)) {
        if (total <= this.limitBytes) break
        metaStore.delete(meta.key)
        blobStore.delete(meta.key)
        total -= meta.bytes
      }
      await transactionDone(transaction)
    })
  }

  remove(key: string): Promise<void> {
    return this.enqueue(async (database) => {
      const transaction = database.transaction([CONTENT_DISK.meta, CONTENT_DISK.blobs], 'readwrite')
      transaction.objectStore(CONTENT_DISK.meta).delete(key)
      transaction.objectStore(CONTENT_DISK.blobs).delete(key)
      await transactionDone(transaction)
    })
  }

  clear(): Promise<void> {
    return this.enqueue(async (database) => {
      const transaction = database.transaction([CONTENT_DISK.meta, CONTENT_DISK.blobs], 'readwrite')
      transaction.objectStore(CONTENT_DISK.meta).clear()
      transaction.objectStore(CONTENT_DISK.blobs).clear()
      await transactionDone(transaction)
    })
  }

  async usageBytes(): Promise<number | null> {
    const database = await this.open().catch(() => null)
    if (!database) return null
    try {
      const transaction = database.transaction(CONTENT_DISK.meta, 'readonly')
      const rows: unknown[] = await requestResult(
        transaction.objectStore(CONTENT_DISK.meta).getAll(),
      )
      await transactionDone(transaction)
      return rows.filter(isMeta).reduce((sum, meta) => sum + meta.bytes, 0)
    } catch {
      return null
    } finally {
      database.close()
    }
  }

  private enqueue(operation: (database: IDBDatabase) => Promise<void>): Promise<void> {
    const next = this.tasks.then(async () => {
      const database = await this.open()
      if (!database) return
      try {
        await operation(database)
      } finally {
        database.close()
      }
    })
    this.tasks = next.catch(() => undefined)
    return next
  }

  private open(): Promise<IDBDatabase | null> {
    const factory = this.factory()
    if (!factory) return Promise.resolve(null)
    return new Promise((resolve, reject) => {
      const request = factory.open(CONTENT_DISK.name, CONTENT_DISK.version)
      request.onupgradeneeded = () => {
        const database = request.result
        if (database.objectStoreNames.contains(CONTENT_DISK.legacy))
          database.deleteObjectStore(CONTENT_DISK.legacy)
        if (!database.objectStoreNames.contains(CONTENT_DISK.meta))
          database.createObjectStore(CONTENT_DISK.meta, { keyPath: 'key' })
        if (!database.objectStoreNames.contains(CONTENT_DISK.blobs))
          database.createObjectStore(CONTENT_DISK.blobs, { keyPath: 'key' })
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  }
}

export { CONTENT_DISK, ContentDisk }

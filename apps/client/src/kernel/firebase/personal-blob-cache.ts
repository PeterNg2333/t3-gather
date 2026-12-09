interface CacheRecord {
  key: string
  blob: Blob
  bytes: number
  sha256: string
  lastUsed: number
}

const MEMORY_BYTES = 8 * 1024 * 1024
const DISK_BYTES = 64 * 1024 * 1024
const CACHE_NAME = 't3-personal-appearance-cache'
const CACHE_SETTING = 't3-personal-appearance-cache-enabled'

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

class PersonalBlobCache {
  private readonly memory = new Map<string, CacheRecord>()
  private memoryBytes = 0
  private generation = 0
  private diskTasks: Promise<void> = Promise.resolve()
  private readonly channel: BroadcastChannel | null

  constructor() {
    this.channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CACHE_NAME)
    if (this.channel)
      this.channel.onmessage = (event: MessageEvent<unknown>) => {
        const message = event.data
        if (
          !message ||
          typeof message !== 'object' ||
          !('action' in message) ||
          (message.action !== 'clear-all' &&
            message.action !== 'disable-all' &&
            message.action !== 'clear-account')
        )
          return
        this.generation += 1
        if (message.action === 'clear-all') this.clearMemory()
        if (message.action === 'clear-account') {
          if (!('uid' in message) || typeof message.uid !== 'string') return
          const uid = message.uid
          this.clearAccountMemory(uid)
          void this.enqueueDisk(() => this.clearAccountDisk(uid))
        } else void this.enqueueDisk(() => this.clearDisk())
      }
  }

  enabled(): boolean {
    try {
      return localStorage.getItem(CACHE_SETTING) === 'true'
    } catch {
      return false
    }
  }

  async setEnabled(enabled: boolean): Promise<void> {
    if (enabled) {
      const database = await this.open()
      if (!database) throw new Error('Device storage is not available in this browser.')
      database.close()
    }
    localStorage.setItem(CACHE_SETTING, String(enabled))
    if (!enabled) {
      this.generation += 1
      this.channel?.postMessage({ action: 'disable-all' })
      await this.enqueueDisk(() => this.clearDisk())
    }
  }

  async clearCache(): Promise<void> {
    this.generation += 1
    this.clearMemory()
    this.channel?.postMessage({ action: 'clear-all' })
    await this.enqueueDisk(() => this.clearDisk())
  }

  async clearSession(uid: string): Promise<void> {
    this.generation += 1
    this.clearAccountMemory(uid)
    this.channel?.postMessage({ action: 'clear-account', uid })
    try {
      await this.enqueueDisk(() => this.clearAccountDisk(uid))
    } finally {
      this.clearMemory()
      this.channel?.close()
    }
  }

  async usageBytes(): Promise<number | null> {
    try {
      const database = await this.open()
      if (!database) return null
      const transaction = database.transaction('payloads', 'readonly')
      const records = (await requestResult(
        transaction.objectStore('payloads').getAll(),
      )) as CacheRecord[]
      await transactionDone(transaction)
      database.close()
      return records.reduce((sum, record) => sum + record.bytes, 0)
    } catch {
      return null
    }
  }

  async get(key: string, sha256: string): Promise<Blob | null> {
    const cached = this.memory.get(key)
    if (cached?.sha256 === sha256) {
      this.memory.delete(key)
      this.memory.set(key, { ...cached, lastUsed: Date.now() })
      return cached.blob
    }
    if (!this.enabled()) return null
    const generation = this.generation
    try {
      const database = await this.open()
      if (!database) return null
      const transaction = database.transaction('payloads', 'readonly')
      const stored = (await requestResult(transaction.objectStore('payloads').get(key))) as
        CacheRecord | undefined
      await transactionDone(transaction)
      database.close()
      if (
        generation !== this.generation ||
        !stored ||
        stored.sha256 !== sha256 ||
        stored.blob.size !== stored.bytes
      )
        return null
      this.putMemory({ ...stored, lastUsed: Date.now() })
      return stored.blob
    } catch {
      return null
    }
  }

  async put(key: string, sha256: string, blob: Blob, expectedGeneration: number): Promise<void> {
    if (expectedGeneration !== this.generation) return
    const record: CacheRecord = { key, sha256, blob, bytes: blob.size, lastUsed: Date.now() }
    this.putMemory(record)
    if (!this.enabled()) return
    await this.enqueueDisk(async () => {
      if (expectedGeneration !== this.generation || !this.enabled()) return
      const database = await this.open()
      if (!database || expectedGeneration !== this.generation) return
      const transaction = database.transaction('payloads', 'readwrite')
      transaction.objectStore('payloads').put(record)
      await transactionDone(transaction)
      await this.pruneDisk(database)
      database.close()
    }).catch(() => undefined)
  }

  async evict(key: string): Promise<void> {
    const previous = this.memory.get(key)
    if (previous) {
      this.memory.delete(key)
      this.memoryBytes -= previous.bytes
    }
    await this.enqueueDisk(async () => {
      const database = await this.open()
      if (!database) return
      const transaction = database.transaction('payloads', 'readwrite')
      transaction.objectStore('payloads').delete(key)
      await transactionDone(transaction)
      database.close()
    }).catch(() => undefined)
  }

  token(): number {
    return this.generation
  }

  private clearMemory(): void {
    this.memory.clear()
    this.memoryBytes = 0
  }

  private clearAccountMemory(uid: string): void {
    for (const [key, record] of this.memory)
      if (key.startsWith(`${uid}/`)) {
        this.memory.delete(key)
        this.memoryBytes -= record.bytes
      }
  }

  private putMemory(record: CacheRecord): void {
    const previous = this.memory.get(record.key)
    if (previous) this.memoryBytes -= previous.bytes
    this.memory.delete(record.key)
    this.memory.set(record.key, record)
    this.memoryBytes += record.bytes
    while (this.memoryBytes > MEMORY_BYTES) {
      const oldest = this.memory.keys().next().value
      if (!oldest) break
      const removed = this.memory.get(oldest)
      this.memory.delete(oldest)
      this.memoryBytes -= removed?.bytes ?? 0
    }
  }

  private enqueueDisk(operation: () => Promise<void>): Promise<void> {
    const next = this.diskTasks.then(operation)
    this.diskTasks = next.catch(() => undefined)
    return next
  }

  private open(): Promise<IDBDatabase | null> {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null)
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(CACHE_NAME, 1)
      request.onupgradeneeded = () => {
        const database = request.result
        if (!database.objectStoreNames.contains('payloads'))
          database.createObjectStore('payloads', { keyPath: 'key' })
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  }

  private async clearDisk(): Promise<void> {
    const database = await this.open()
    if (!database) return
    const transaction = database.transaction('payloads', 'readwrite')
    const store = transaction.objectStore('payloads')
    store.clear()
    await transactionDone(transaction)
    database.close()
  }

  private async clearAccountDisk(uid: string): Promise<void> {
    const database = await this.open()
    if (!database) return
    const transaction = database.transaction('payloads', 'readwrite')
    const store = transaction.objectStore('payloads')
    const keys = await requestResult(store.getAllKeys())
    for (const key of keys)
      if (typeof key === 'string' && key.startsWith(`${uid}/`)) store.delete(key)
    await transactionDone(transaction)
    database.close()
  }

  private async pruneDisk(database: IDBDatabase): Promise<void> {
    const transaction = database.transaction('payloads', 'readwrite')
    const store = transaction.objectStore('payloads')
    const records = (await requestResult(store.getAll())) as CacheRecord[]
    let total = records.reduce((sum, record) => sum + record.bytes, 0)
    for (const record of records.sort((left, right) => left.lastUsed - right.lastUsed)) {
      if (total <= DISK_BYTES) break
      store.delete(record.key)
      total -= record.bytes
    }
    await transactionDone(transaction)
  }
}

export { PersonalBlobCache }

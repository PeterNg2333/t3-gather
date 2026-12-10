import { IDBFactory } from 'fake-indexeddb'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { CONTENT_DISK, ContentDisk } from '@/kernel/host/content-disk.service.ts'
import { contentKey } from '@/kernel/host/content-key.helper.ts'
import { CONTENT_STORE, DeviceContentStore } from '@/kernel/host/content-store.service.ts'
import type { ContentKey, ContentKind } from '@/kernel/ports/content.port.ts'

const sha256 = async (text: string): Promise<string> =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))),
    (byte) => byte.toString(16).padStart(2, '0'),
  ).join('')

const textKind = (expected: string, maxBytes = 1024): ContentKind<string> => ({
  name: 'text',
  maxBytes,
  encode: (value) => new Blob([value], { type: 'text/plain' }),
  decode: async (blob) => {
    const text = await blob.text()
    return (await sha256(text)) === expected ? text : null
  },
})

const keyFor = async (name: string, text: string): Promise<{ key: ContentKey; hash: string }> => {
  const hash = await sha256(text)
  const key = contentKey({ kind: 'test', scope: ['owner'], version: 'v1', name, sha256: hash })
  if (!key) throw new Error('invalid test key')
  return { key, hash }
}

const channels: BroadcastChannel[] = []
const openChannel = (name: string): BroadcastChannel => {
  const channel = new BroadcastChannel(name)
  channels.push(channel)
  return channel
}

const storeOn = (
  factory: IDBFactory | null,
  options: { diskBytes?: number; memoryBytes?: number; channel?: BroadcastChannel | null } = {},
) =>
  new DeviceContentStore({
    memoryBytes: options.memoryBytes,
    channel: options.channel ?? null,
    disk: new ContentDisk(options.diskBytes ?? CONTENT_STORE.diskBytes, () => factory),
  })

const counted = (text: string | null) => {
  const fetch = vi.fn(async () => text)
  return fetch
}

const settings = (initial: Record<string, string> = {}) => {
  const values = new Map(Object.entries(initial))
  vi.stubGlobal('localStorage', {
    getItem: (name: string) => values.get(name) ?? null,
    setItem: (name: string, value: string) => void values.set(name, value),
    removeItem: (name: string) => void values.delete(name),
  })
  return values
}

const until = async (condition: () => Promise<boolean>): Promise<void> => {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await condition()) return
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  throw new Error('condition timed out')
}

afterEach(() => {
  channels.splice(0).forEach((channel) => channel.close())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('DeviceContentStore', () => {
  test('dispose closes the channel and preserves content for the next store', async () => {
    const factory = new IDBFactory()
    const channel = openChannel(`dispose-${crypto.randomUUID()}`)
    const close = vi.spyOn(channel, 'close')
    const first = storeOn(factory, { channel })
    const { key, hash } = await keyFor('a', 'alpha')
    await first.load(key, textKind(hash), counted('alpha'), 'visible')
    await first.usageBytes()
    first.dispose()
    expect(close).toHaveBeenCalledOnce()
    const fetch = counted('alpha')
    expect(await storeOn(factory).load(key, textKind(hash), fetch, 'visible')).toBe('alpha')
    expect(fetch).not.toHaveBeenCalled()
  })

  test('serves a second load from memory and a reloaded store from the device cache', async () => {
    const factory = new IDBFactory()
    const { key, hash } = await keyFor('a', 'alpha')
    const fetch = counted('alpha')
    const first = storeOn(factory)
    expect(await first.load(key, textKind(hash), fetch, 'visible')).toBe('alpha')
    expect(await first.load(key, textKind(hash), fetch, 'visible')).toBe('alpha')
    await first.usageBytes()
    const reloaded = storeOn(factory)
    expect(await reloaded.load(key, textKind(hash), fetch, 'self')).toBe('alpha')
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(await reloaded.usageBytes()).toBe(5)
  })

  test('shares one network request between concurrent loads of the same key', async () => {
    const { key, hash } = await keyFor('a', 'alpha')
    const fetch = counted('alpha')
    const store = storeOn(new IDBFactory())
    const results = await Promise.all([
      store.load(key, textKind(hash), fetch, 'gallery'),
      store.load(key, textKind(hash), fetch, 'self'),
    ])
    expect(results).toEqual(['alpha', 'alpha'])
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  test('evicts the least recently used device entry when the byte limit is passed', async () => {
    let clock = 0
    vi.spyOn(Date, 'now').mockImplementation(() => (clock += 1))
    const factory = new IDBFactory()
    const store = storeOn(factory, { diskBytes: 10, memoryBytes: 0 })
    const a = await keyFor('a', 'aaaa')
    const b = await keyFor('b', 'bbbb')
    const c = await keyFor('c', 'cccc')
    await store.load(a.key, textKind(a.hash), counted('aaaa'), 'visible')
    await store.load(b.key, textKind(b.hash), counted('bbbb'), 'visible')
    expect(await store.load(a.key, textKind(a.hash), counted(null), 'visible')).toBe('aaaa')
    await store.load(c.key, textKind(c.hash), counted('cccc'), 'visible')
    expect(await store.usageBytes()).toBe(8)
    const reloaded = storeOn(factory, { diskBytes: 10 })
    expect(await reloaded.load(a.key, textKind(a.hash), counted(null), 'visible')).toBe('aaaa')
    expect(await reloaded.load(c.key, textKind(c.hash), counted(null), 'visible')).toBe('cccc')
    expect(await reloaded.load(b.key, textKind(b.hash), counted(null), 'visible')).toBeNull()
  })

  test('returns zero-byte and oversized values without caching them', async () => {
    const factory = new IDBFactory()
    const store = storeOn(factory)
    const empty = await keyFor('empty', '')
    const large = await keyFor('large', 'x'.repeat(32))
    const emptyFetch = counted('')
    const largeFetch = counted('x'.repeat(32))
    expect(await store.load(empty.key, textKind(empty.hash), emptyFetch, 'visible')).toBe('')
    expect(await store.load(empty.key, textKind(empty.hash), emptyFetch, 'visible')).toBe('')
    expect(
      await store.load(large.key, textKind(large.hash, 16), largeFetch, 'visible'),
    ).toHaveLength(32)
    expect(
      await store.load(large.key, textKind(large.hash, 16), largeFetch, 'visible'),
    ).toHaveLength(32)
    expect(emptyFetch).toHaveBeenCalledTimes(2)
    expect(largeFetch).toHaveBeenCalledTimes(2)
    expect(await store.usageBytes()).toBe(0)
  })

  test('drops a corrupted or hash-mismatched device entry and loads it from the network', async () => {
    const factory = new IDBFactory()
    const { key, hash } = await keyFor('a', 'alpha')
    await storeOn(factory).load(key, textKind(hash), counted('alpha'), 'visible')
    const database = await new Promise<IDBDatabase>((resolve) => {
      const request = factory.open(CONTENT_DISK.name, CONTENT_DISK.version)
      request.onsuccess = () => resolve(request.result)
    })
    const transaction = database.transaction(CONTENT_DISK.blobs, 'readwrite')
    transaction.objectStore(CONTENT_DISK.blobs).put({ key, blob: new Blob(['ALPHA']) })
    await new Promise((resolve) => (transaction.oncomplete = resolve))
    database.close()
    const fetch = counted('alpha')
    const reloaded = storeOn(factory)
    expect(await reloaded.load(key, textKind(hash), fetch, 'visible')).toBe('alpha')
    expect(fetch).toHaveBeenCalledTimes(1)
    await reloaded.usageBytes()
    expect(await storeOn(factory).load(key, textKind(hash), counted(null), 'visible')).toBe('alpha')
  })

  test('keeps a valid disk entry when verification is temporarily unavailable', async () => {
    const factory = new IDBFactory()
    const { key, hash } = await keyFor('recovering', 'alpha')
    const first = storeOn(factory)
    await first.load(key, textKind(hash), counted('alpha'), 'self')
    await first.usageBytes()
    const kind = textKind(hash)
    const decode = vi.spyOn(kind, 'decode').mockRejectedValueOnce(new Error('decoder busy'))
    const reloaded = storeOn(factory)
    await expect(reloaded.load(key, kind, counted(null), 'self')).rejects.toThrow('decoder busy')
    expect(await reloaded.usageBytes()).toBe(5)
    expect(await reloaded.load(key, kind, counted(null), 'self')).toBe('alpha')
    expect(decode).toHaveBeenCalledTimes(2)
  })

  test('returns verified content while persistence is pending and cancels a late write on clear', async () => {
    const factory = new IDBFactory()
    const disk = new ContentDisk(CONTENT_STORE.diskBytes, () => factory)
    const original = disk.write.bind(disk)
    let release: () => void = () => {}
    const blocked = new Promise<void>((resolve) => {
      release = resolve
    })
    vi.spyOn(disk, 'write').mockImplementation(async (...args) => {
      await blocked
      return original(...args)
    })
    const store = new DeviceContentStore({ channel: null, disk })
    const { key, hash } = await keyFor('pending', 'alpha')
    expect(await store.load(key, textKind(hash), counted('alpha'), 'self')).toBe('alpha')
    expect(await store.load(key, textKind(hash), counted(null), 'self')).toBe('alpha')
    await store.clear()
    release()
    await vi.waitFor(async () => expect(await store.usageBytes()).toBe(0))
    expect(await storeOn(factory).load(key, textKind(hash), counted(null), 'self')).toBeNull()
  })

  test('dispose prevents pending cache writes from appearing after the store closes', async () => {
    const factory = new IDBFactory()
    const disk = new ContentDisk(CONTENT_STORE.diskBytes, () => factory)
    const write = disk.write.bind(disk)
    let release: () => void = () => {}
    const blocked = new Promise<void>((resolve) => {
      release = resolve
    })
    vi.spyOn(disk, 'write').mockImplementation(async (...args) => {
      await blocked
      return write(...args)
    })
    const store = new DeviceContentStore({ channel: null, disk })
    const { key, hash } = await keyFor('disposed', 'alpha')
    expect(await store.load(key, textKind(hash), counted('alpha'), 'self')).toBe('alpha')
    store.dispose()
    release()
    await vi.waitFor(async () => expect(await disk.usageBytes()).toBe(0))
  })

  test('a cache upgrade blocked by an older tab falls back to network content', async () => {
    const factory = new IDBFactory()
    const old = await new Promise<IDBDatabase>((resolve) => {
      const request = factory.open(CONTENT_DISK.name, 1)
      request.onsuccess = () => resolve(request.result)
    })
    const disk = new ContentDisk(CONTENT_STORE.diskBytes, () => factory)
    const store = new DeviceContentStore({ channel: null, disk })
    const { key, hash } = await keyFor('blocked', 'alpha')
    expect(await store.load(key, textKind(hash), counted('alpha'), 'self')).toBe('alpha')
    store.dispose()
    old.close()
    await expect(new ContentDisk(CONTENT_STORE.diskBytes, () => factory).available()).resolves.toBe(
      true,
    )
  })

  test('keeps working from memory and the network when IndexedDB is unavailable', async () => {
    const { key, hash } = await keyFor('a', 'alpha')
    const fetch = counted('alpha')
    const store = storeOn(null)
    expect(await store.load(key, textKind(hash), fetch, 'visible')).toBe('alpha')
    expect(await store.load(key, textKind(hash), fetch, 'visible')).toBe('alpha')
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(await store.usageBytes()).toBeNull()
    await expect(store.setEnabled(true)).rejects.toThrow('not available')
    await expect(store.clear()).resolves.toBeUndefined()
    const broken = new IDBFactory()
    vi.spyOn(broken, 'open').mockImplementation(() => {
      throw new Error('quota exceeded')
    })
    expect(await storeOn(broken).load(key, textKind(hash), counted('alpha'), 'visible')).toBe(
      'alpha',
    )
  })

  test('is on by default and respects an explicit opt-out', async () => {
    const values = settings()
    const factory = new IDBFactory()
    const { key, hash } = await keyFor('a', 'alpha')
    const store = storeOn(factory)
    expect(store.enabled()).toBe(true)
    await store.load(key, textKind(hash), counted('alpha'), 'visible')
    expect(await store.usageBytes()).toBe(5)
    await store.setEnabled(false)
    expect(values.get(CONTENT_STORE.setting)).toBe('false')
    expect(await store.usageBytes()).toBe(0)
    const optedOut = storeOn(factory)
    expect(optedOut.enabled()).toBe(false)
    const fetch = counted('alpha')
    await optedOut.load(key, textKind(hash), fetch, 'visible')
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(await optedOut.usageBytes()).toBe(0)
    await optedOut.setEnabled(true)
    expect(values.get(CONTENT_STORE.setting)).toBe('true')
    expect(optedOut.enabled()).toBe(true)
  })

  test('opens over legacy appearance cache data without crashing', async () => {
    const factory = new IDBFactory()
    await new Promise<void>((resolve) => {
      const request = factory.open(CONTENT_DISK.name, 1)
      request.onupgradeneeded = () =>
        request.result.createObjectStore(CONTENT_DISK.legacy, { keyPath: 'key' })
      request.onsuccess = () => {
        const transaction = request.result.transaction(CONTENT_DISK.legacy, 'readwrite')
        transaction.objectStore(CONTENT_DISK.legacy).put({
          key: 'viewer/owner/package/v1/base',
          blob: 'not a blob',
          bytes: 'broken',
          sha256: 'hash',
          lastUsed: 0,
        })
        transaction.oncomplete = () => {
          request.result.close()
          resolve()
        }
      }
    })
    const { key, hash } = await keyFor('a', 'alpha')
    const store = storeOn(factory)
    expect(await store.usageBytes()).toBe(0)
    expect(await store.load(key, textKind(hash), counted('alpha'), 'visible')).toBe('alpha')
    expect(await store.usageBytes()).toBe(5)
  })

  test('clears every tab and ignores a late network result from before the clear', async () => {
    const factory = new IDBFactory()
    const name = `content-${crypto.randomUUID()}`
    const left = storeOn(factory, { channel: openChannel(name) })
    const right = storeOn(factory, { channel: openChannel(name) })
    const { key, hash } = await keyFor('a', 'alpha')
    await left.load(key, textKind(hash), counted('alpha'), 'visible')
    let release: (value: string) => void = () => {}
    let started = false
    const other = await keyFor('b', 'bravo')
    const late = right.load(
      other.key,
      textKind(other.hash),
      () =>
        new Promise<string>((resolve) => {
          started = true
          release = resolve
        }),
      'visible',
    )
    await until(async () => started)
    await right.clear()
    release('bravo')
    expect(await late).toBe('bravo')
    expect(await right.usageBytes()).toBe(0)
    await until(async () => {
      const fetch = counted('alpha')
      await left.load(key, textKind(hash), fetch, 'visible')
      return fetch.mock.calls.length === 1
    })
    expect(await left.usageBytes()).toBe(5)
  })
})

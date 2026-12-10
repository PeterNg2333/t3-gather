import { IDBFactory } from 'fake-indexeddb'
import { Bytes, getDocFromServer, type DocumentData, type Firestore } from 'firebase/firestore'
import type * as FirestoreModule from 'firebase/firestore'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { CONTENT_DISK, ContentDisk } from '@/kernel/host/content-disk.service.ts'
import { CONTENT_STORE, DeviceContentStore } from '@/kernel/host/content-store.service.ts'
import { PersonalAppearanceAdapter } from '@/kernel/firebase/personal-appearance.adapter.ts'
import type { AppearanceManifest, AppearanceRef } from '@/shared/assets/appearance-package.dto.ts'

const firestore = vi.hoisted(() => ({
  server: new Map<string, unknown>(),
  cache: new Map<string, unknown>(),
  serverReads: [] as string[],
  payloadWait: Promise.resolve(),
}))

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof FirestoreModule>()
  const snapshot = (path: string, data: unknown) => ({
    exists: () => data !== undefined,
    data: () => data as DocumentData | undefined,
    ref: { path },
  })
  return {
    ...actual,
    doc: (parent: { path?: string }, ...segments: string[]) => ({
      path: [...(parent.path ? [parent.path] : []), ...segments].join('/'),
    }),
    getDocFromServer: vi.fn(async ({ path }: { path: string }) => {
      firestore.serverReads.push(path)
      if (path.includes('/payloads/')) await firestore.payloadWait
      const data = firestore.server.get(path)
      if (data !== undefined) firestore.cache.set(path, data)
      return snapshot(path, data)
    }),
    getDocFromCache: vi.fn(async ({ path }: { path: string }) => {
      if (!firestore.cache.has(path)) throw new Error('Failed to get document from cache.')
      return snapshot(path, firestore.cache.get(path))
    }),
  }
})

const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWL6n8bwHwAAAP//t07F4gAAAAZJREFUAwAGPAJnX5i+PwAAAABJRU5ErkJggg==',
  ),
  (character) => character.charCodeAt(0),
)
const OWNER = 'owner-uid'
const ref: Extract<AppearanceRef, { source: 'personal' }> = {
  source: 'personal',
  ownerUid: OWNER,
  packageId: 'cached-pack',
  versionId: 'v-cache',
}
const root = `personalAppearances/${OWNER}`

const sha256 = async (bytes: Uint8Array): Promise<string> => {
  const buffer = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(buffer).set(bytes)
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}

const manifestFor = (hash: string): AppearanceManifest => {
  const frame = {
    payloadId: 'base',
    cropRect: { x: 0, y: 0, w: 1, h: 1 },
    sourceSize: { w: 1, h: 1 },
    sourceOffset: { x: 0, y: 0 },
    footAnchor: { x: 0, y: 1 },
    durationMs: 200,
  }
  const directions = (): AppearanceManifest['clips'][string] => ({
    up: { loop: true, base: [frame] },
    down: { loop: true, base: [frame] },
    right: { loop: true, base: [frame] },
    left: { mirrorOf: 'right' },
  })
  const payload = { mime: 'image/png', byteLength: PNG.byteLength, width: 1, height: 1 } as const
  return {
    schemaVersion: 1,
    source: 'personal',
    ownerUid: OWNER,
    packageId: ref.packageId,
    versionId: ref.versionId,
    style: 'pixel',
    renderer: 'sprite',
    canvasSize: { w: 1, h: 1 },
    displayHeightTiles: 1,
    thumbnailId: 'thumbnail',
    payloads: [
      { id: 'base', layer: 'base', sha256: hash, ...payload },
      { id: 'thumbnail', layer: 'thumbnail', sha256: hash, ...payload },
    ],
    clips: { idle: directions(), walk: directions() },
  }
}

const seed = async () => {
  const hash = await sha256(PNG)
  firestore.server.set(root, {
    activeSlot: 's1',
    previousSlot: null,
    candidateSlot: null,
    revision: 3,
  })
  firestore.server.set(`${root}/versions/s1`, {
    packageId: ref.packageId,
    versionId: ref.versionId,
    ownerUid: OWNER,
    state: 'ready',
    payloadCount: 2,
    totalBytes: PNG.byteLength * 2,
    changedPayloadId: 'thumbnail',
    manifestJson: JSON.stringify(manifestFor(hash)),
  })
  for (const id of ['base', 'thumbnail'])
    firestore.server.set(`${root}/versions/s1/payloads/${id}`, {
      id,
      bytes: Bytes.fromUint8Array(PNG),
      sha256: hash,
      mime: 'image/png',
    })
}

const adapterOn = (factory: IDBFactory) =>
  new PersonalAppearanceAdapter({} as Firestore, 'viewer-uid', storeOn(factory))

const storeOn = (factory: IDBFactory) =>
  new DeviceContentStore({
    channel: null,
    disk: new ContentDisk(CONTENT_STORE.diskBytes, () => factory),
  })

const view = async (adapter: PersonalAppearanceAdapter) => {
  const manifest = await adapter.manifest(ref)
  const blob = await adapter.payload(ref, 'base', 'visible')
  return { manifest, blob }
}

beforeEach(async () => {
  firestore.server.clear()
  firestore.cache.clear()
  firestore.serverReads.length = 0
  firestore.payloadWait = Promise.resolve()
  await seed()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('personal appearance content cache', () => {
  test('retries a cached version location after a transient server failure without a new adapter', async () => {
    firestore.cache.set(`${root}/versions/s1`, firestore.server.get(`${root}/versions/s1`))
    const adapter = adapterOn(new IDBFactory())
    await adapter.manifest(ref)
    vi.mocked(getDocFromServer).mockClear().mockRejectedValueOnce(new Error('temporary outage'))
    expect((await adapter.payload(ref, 'base'))?.size).toBe(PNG.byteLength)
    await adapter.manifest(ref)
    expect((await adapter.payload(ref, 'thumbnail'))?.size).toBe(PNG.byteLength)
    expect(
      vi.mocked(getDocFromServer).mock.calls.filter(([reference]) => reference.path === root),
    ).toHaveLength(2)
  })

  test('manifest refreshes also preserve a payload still downloading from Firestore', async () => {
    const adapter = adapterOn(new IDBFactory())
    await adapter.manifest(ref)
    let release: () => void = () => {}
    firestore.payloadWait = new Promise<void>((resolve) => {
      release = resolve
    })
    const downloading = adapter.payload(ref, 'base')
    await vi.waitFor(() =>
      expect(firestore.serverReads).toContain(`${root}/versions/s1/payloads/base`),
    )
    await adapter.manifest(ref)
    release()
    expect((await downloading)?.size).toBe(PNG.byteLength)
  })

  test('another view refreshing the manifest does not cancel an authorized payload', async () => {
    const content = storeOn(new IDBFactory())
    const adapter = new PersonalAppearanceAdapter({} as Firestore, 'viewer-uid', content)
    await adapter.manifest(ref)
    let complete: (blob: Blob) => void = () => {}
    const pending = new Promise<Blob>((resolve) => {
      complete = resolve
    })
    vi.spyOn(content, 'load').mockReturnValueOnce(pending)
    const downloading = adapter.payload(ref, 'base')
    await adapter.manifest(ref)
    complete(new Blob([PNG], { type: 'image/png' }))
    expect((await downloading)?.size).toBe(PNG.byteLength)
  })

  test('sign-out still rejects a payload that finishes after authorization is cleared', async () => {
    const content = storeOn(new IDBFactory())
    const adapter = new PersonalAppearanceAdapter({} as Firestore, 'viewer-uid', content)
    await adapter.manifest(ref)
    let complete: () => void = () => {}
    firestore.payloadWait = new Promise<void>((resolve) => {
      complete = resolve
    })
    const downloading = adapter.payload(ref, 'base')
    await vi.waitFor(() =>
      expect(firestore.serverReads).toContain(`${root}/versions/s1/payloads/base`),
    )
    await adapter.clear()
    await adapter.manifest(ref)
    complete()
    expect(await downloading).toBeNull()
    expect(await content.usageBytes()).toBe(0)
  })

  test('preserves a transient manifest failure for the caller to retry', async () => {
    const adapter = adapterOn(new IDBFactory())
    vi.mocked(getDocFromServer).mockRejectedValueOnce(new Error('network unavailable'))
    await expect(adapter.manifest(ref)).rejects.toThrow('network unavailable')
    expect((await adapter.manifest(ref))?.versionId).toBe(ref.versionId)
  })

  test('does not retry a rejected payload permission as a network failure', async () => {
    const adapter = adapterOn(new IDBFactory())
    await adapter.manifest(ref)
    const read = vi.mocked(getDocFromServer)
    const count = read.mock.calls.length
    read.mockRejectedValueOnce(
      Object.assign(new Error('not allowed'), { code: 'permission-denied' }),
    )
    expect(await adapter.payload(ref, 'base')).toBeNull()
    expect(read.mock.calls).toHaveLength(count + 1)
  })

  test('refreshes expired authorization without treating valid content as invalid', async () => {
    const adapter = adapterOn(new IDBFactory())
    await adapter.manifest(ref)
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 15 * 60_000 + 1)
    await expect(adapter.payload(ref, 'base')).rejects.toThrow('needs to be refreshed')
    await adapter.manifest(ref)
    expect((await adapter.payload(ref, 'base'))?.size).toBe(PNG.byteLength)
  })

  test('a second view of the same appearance makes zero Firestore server reads', async () => {
    const factory = new IDBFactory()
    const first = adapterOn(factory)
    const cold = await view(first)
    expect(cold.manifest?.versionId).toBe(ref.versionId)
    expect(cold.blob?.size).toBe(PNG.byteLength)
    expect(firestore.serverReads).toHaveLength(3)

    firestore.serverReads.length = 0
    expect((await view(first)).blob?.size).toBe(PNG.byteLength)
    expect(firestore.serverReads).toEqual([])

    const reloaded = await view(adapterOn(factory))
    expect(reloaded.manifest?.versionId).toBe(ref.versionId)
    expect(reloaded.blob?.type).toBe('image/png')
    expect(firestore.serverReads).toEqual([])
  })

  test('locates the payload on the server when only the manifest is cached', async () => {
    const factory = new IDBFactory()
    await adapterOn(factory).manifest(ref)
    firestore.serverReads.length = 0
    const { blob } = await view(adapterOn(factory))
    expect(blob?.size).toBe(PNG.byteLength)
    expect(firestore.serverReads).toEqual([
      root,
      `${root}/versions/s1`,
      `${root}/versions/s1/payloads/base`,
    ])
  })

  test('a hash-mismatched device copy falls back to the network', async () => {
    const factory = new IDBFactory()
    await view(adapterOn(factory))
    const database = await new Promise<IDBDatabase>((resolve) => {
      const request = factory.open(CONTENT_DISK.name, CONTENT_DISK.version)
      request.onsuccess = () => resolve(request.result)
    })
    const keys = await new Promise<IDBValidKey[]>((resolve) => {
      const request = database
        .transaction(CONTENT_DISK.blobs)
        .objectStore(CONTENT_DISK.blobs)
        .getAllKeys()
      request.onsuccess = () => resolve(request.result)
    })
    const corrupted = new Uint8Array(PNG)
    corrupted[PNG.byteLength - 1] ^= 1
    const transaction = database.transaction(CONTENT_DISK.blobs, 'readwrite')
    for (const key of keys)
      transaction
        .objectStore(CONTENT_DISK.blobs)
        .put({ key, blob: new Blob([corrupted], { type: 'image/png' }) })
    await new Promise((resolve) => (transaction.oncomplete = resolve))
    database.close()
    expect(keys).toEqual([
      `appearance/${OWNER}/${ref.packageId}/${ref.versionId}/base#${await sha256(PNG)}`,
    ])

    firestore.serverReads.length = 0
    const { blob } = await view(adapterOn(factory))
    expect(new Uint8Array(await blob!.arrayBuffer())).toEqual(PNG)
    expect(firestore.serverReads).toContain(`${root}/versions/s1/payloads/base`)
  })

  test('an explicit opt-out keeps payloads off the device', async () => {
    const values = new Map<string, string>([[CONTENT_STORE.setting, 'false']])
    vi.stubGlobal('localStorage', {
      getItem: (name: string) => values.get(name) ?? null,
      setItem: (name: string, value: string) => void values.set(name, value),
    })
    const factory = new IDBFactory()
    const first = adapterOn(factory)
    expect(first.cacheEnabled()).toBe(false)
    await view(first)
    expect(await first.cacheUsageBytes()).toBe(0)
    firestore.serverReads.length = 0
    await view(adapterOn(factory))
    expect(firestore.serverReads).toContain(`${root}/versions/s1/payloads/base`)
  })

  test('signing out clears authorization and the device copy', async () => {
    const factory = new IDBFactory()
    const adapter = adapterOn(factory)
    await view(adapter)
    expect(await adapter.cacheUsageBytes()).toBe(PNG.byteLength)
    await adapter.clear()
    expect(await adapter.payload(ref, 'base')).toBeNull()
    expect(await adapter.cacheUsageBytes()).toBe(0)
  })
})

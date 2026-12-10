import { beforeEach, describe, expect, test, vi } from 'vitest'
import { createGameAssets } from '@/kernel/host/game-assets.service.ts'
import type { DataPort, DataTransaction, DocRef, ReceiveDoc } from '@/kernel/ports/data.port.ts'
import type { AssetLibraryDoc } from '@/shared/data/asset-library.dto.ts'
import { assetUsage } from '@/shared/assets/asset-library.helper.ts'
import { prepareAssetUpload } from '@/shared/assets/upload.helper.ts'

vi.mock('@/shared/assets/upload.helper.ts', () => ({
  prepareAssetUpload: vi.fn(async () => 'data:image/png;base64,aGVsbG8='),
}))

const fixture = () => {
  const libraries = new Map<string, AssetLibraryDoc>()
  const watches: {
    uid: string
    receive: ReceiveDoc<'assetLibraries'>
    stop: ReturnType<typeof vi.fn>
  }[] = []
  let nextId = 0
  const get = vi.fn(async (ref: DocRef<'assetLibraries'>) => libraries.get(ref.id) ?? null)
  const set = vi.fn((ref: DocRef<'assetLibraries'>, value: AssetLibraryDoc) => {
    libraries.set(ref.id, { ...value, updatedAt: 1 })
    for (const watch of watches)
      if (watch.uid === ref.id) watch.receive(libraries.get(ref.id) ?? null)
  })
  const transaction = { get, set } as unknown as DataTransaction
  const data = {
    watchDoc: vi.fn((ref: DocRef<'assetLibraries'>, receive: ReceiveDoc<'assetLibraries'>) => {
      const stop = vi.fn()
      watches.push({ uid: ref.id, receive, stop })
      return stop
    }),
    newId: vi.fn(() => `asset-${++nextId}`),
    transact: vi.fn(<T>(run: (transaction: DataTransaction) => Promise<T>) => run(transaction)),
  }
  return { data: data as unknown as DataPort, calls: data, libraries, watches, get, set }
}

const image = () => new File(['image'], 'plant.png', { type: 'image/png' })

describe('game asset capabilities', () => {
  beforeEach(() => vi.clearAllMocks())

  test('visitors can observe an owner library but cannot prepare or mutate uploads', async () => {
    const fake = fixture()
    const assets = createGameAssets(fake.data, 'bob')
    const library = assets.open('alice')
    expect(fake.calls.watchDoc).not.toHaveBeenCalled()
    const changed = vi.fn()
    const stop = library.subscribe(changed)
    expect(fake.watches[0]?.uid).toBe('alice')
    const saved: AssetLibraryDoc = { slots: {}, updatedAt: 3 }
    fake.watches[0]!.receive(saved)
    expect(library.get()).toEqual({ library: saved, loading: false, error: null })
    expect(changed).toHaveBeenCalledOnce()

    await expect(library.upload(image(), 'furniture')).rejects.toThrow('Only the owner')
    await expect(library.remove('0', 'existing')).rejects.toThrow('Only the owner')
    expect(prepareAssetUpload).not.toHaveBeenCalled()
    expect(fake.calls.newId).not.toHaveBeenCalled()
    expect(fake.calls.transact).not.toHaveBeenCalled()
    stop()
    expect(fake.watches[0]!.stop).toHaveBeenCalledOnce()
    assets.dispose()
  })

  test('owners use the existing upload and removal transactions for their own library', async () => {
    const fake = fixture()
    const assets = createGameAssets(fake.data, 'alice')
    const library = assets.open('alice')
    const stop = library.subscribe(vi.fn())
    const file = image()
    const id = await library.upload(file, 'furniture')
    expect(id).toBe('asset-1')
    expect(prepareAssetUpload).toHaveBeenCalledWith(file, 'furniture')
    expect(fake.libraries.get('alice')?.slots['0']).toMatchObject({
      id,
      kind: 'furniture',
      name: 'plant',
    })
    expect(fake.libraries.has('bob')).toBe(false)
    expect(assetUsage(library.get().library).count).toBe(1)
    await library.remove('0', id)
    expect(assetUsage(library.get().library).count).toBe(0)
    expect(fake.calls.transact).toHaveBeenCalledTimes(2)
    stop()
    assets.dispose()
  })

  test('last unsubscribe releases the feed and resubscribing opens it again', () => {
    const fake = fixture()
    const assets = createGameAssets(fake.data, 'alice')
    const library = assets.open('alice')
    const first = library.subscribe(vi.fn())
    const second = library.subscribe(vi.fn())
    expect(fake.calls.watchDoc).toHaveBeenCalledOnce()
    first()
    expect(fake.watches[0]!.stop).not.toHaveBeenCalled()
    second()
    second()
    expect(fake.watches[0]!.stop).toHaveBeenCalledOnce()
    const third = library.subscribe(vi.fn())
    expect(fake.calls.watchDoc).toHaveBeenCalledTimes(2)
    third()
    assets.dispose()
  })

  test('closing a library rejects new mutations and cannot reattach its feed', async () => {
    const fake = fixture()
    const assets = createGameAssets(fake.data, 'alice')
    const library = assets.open('alice')
    const stop = library.subscribe(vi.fn())
    library.dispose()
    library.dispose()
    stop()
    library.subscribe(vi.fn())()
    expect(fake.watches[0]!.stop).toHaveBeenCalledOnce()
    expect(fake.calls.watchDoc).toHaveBeenCalledOnce()
    await expect(library.upload(image(), 'background')).rejects.toThrow('closed')
    await expect(library.remove('0', 'existing')).rejects.toThrow('closed')
    expect(fake.calls.transact).not.toHaveBeenCalled()
    expect(prepareAssetUpload).not.toHaveBeenCalled()
    const reopened = assets.open('alice')
    reopened.subscribe(vi.fn())
    expect(fake.calls.watchDoc).toHaveBeenCalledTimes(2)
    assets.dispose()
  })

  test.each(['library', 'runtime'] as const)(
    'closing the %s during image preparation prevents transaction admission',
    async (scope) => {
      const fake = fixture()
      const assets = createGameAssets(fake.data, 'alice')
      const library = assets.open('alice')
      const prepared = Promise.withResolvers<string>()
      vi.mocked(prepareAssetUpload).mockReturnValueOnce(prepared.promise)
      const uploading = library.upload(image(), 'furniture')
      expect(prepareAssetUpload).toHaveBeenCalledOnce()
      expect(fake.calls.transact).not.toHaveBeenCalled()
      if (scope === 'library') library.dispose()
      else assets.dispose()
      prepared.resolve('data:image/png;base64,aGVsbG8=')
      await expect(uploading).rejects.toThrow('closed')
      expect(fake.calls.newId).not.toHaveBeenCalled()
      expect(fake.calls.transact).not.toHaveBeenCalled()
      expect(fake.set).not.toHaveBeenCalled()
      expect(fake.libraries.size).toBe(0)
      assets.dispose()
    },
  )

  test('closing the runtime during an upload transaction read prevents its pending write', async () => {
    const fake = fixture()
    const assets = createGameAssets(fake.data, 'alice')
    const library = assets.open('alice')
    const read = Promise.withResolvers<AssetLibraryDoc | null>()
    fake.get.mockReturnValueOnce(read.promise)
    const uploading = library.upload(image(), 'furniture')
    await vi.waitFor(() => expect(fake.get).toHaveBeenCalledOnce())
    assets.dispose()
    read.resolve(null)
    await expect(uploading).rejects.toThrow('closed')
    expect(fake.calls.transact).toHaveBeenCalledOnce()
    expect(fake.set).not.toHaveBeenCalled()
    expect(fake.libraries.size).toBe(0)
  })

  test('closing during a removal transaction read preserves the existing asset', async () => {
    const fake = fixture()
    const assets = createGameAssets(fake.data, 'alice')
    const library = assets.open('alice')
    const id = await library.upload(image(), 'furniture')
    const original = fake.libraries.get('alice')!
    fake.set.mockClear()
    const read = Promise.withResolvers<AssetLibraryDoc | null>()
    fake.get.mockReturnValueOnce(read.promise)
    const removing = library.remove('0', id)
    library.dispose()
    read.resolve(original)
    await expect(removing).rejects.toThrow('closed')
    expect(fake.set).not.toHaveBeenCalled()
    expect(fake.libraries.get('alice')).toEqual(original)
    assets.dispose()
  })

  test('closing the runtime factory releases all subscriptions and rejects further access', async () => {
    const fake = fixture()
    const assets = createGameAssets(fake.data, 'alice')
    const own = assets.open('alice')
    const other = assets.open('bob')
    const stopOwn = own.subscribe(vi.fn())
    const stopOther = other.subscribe(vi.fn())
    assets.dispose()
    assets.dispose()
    stopOwn()
    stopOther()
    own.subscribe(vi.fn())()
    expect(fake.watches.map((watch) => watch.stop.mock.calls.length)).toEqual([1, 1])
    expect(fake.calls.watchDoc).toHaveBeenCalledTimes(2)
    expect(() => assets.open('alice')).toThrow('closed')
    await expect(own.upload(image(), 'furniture')).rejects.toThrow('closed')
    await expect(own.remove('0', 'existing')).rejects.toThrow('closed')
    expect(fake.calls.transact).not.toHaveBeenCalled()
  })
})

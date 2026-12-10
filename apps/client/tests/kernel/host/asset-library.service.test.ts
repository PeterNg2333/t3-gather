import { describe, expect, test, vi } from 'vitest'
import type { DataPort, DataTransaction } from '@/kernel/ports/data.port.ts'
import { AssetLibraryService } from '@/kernel/host/asset-library.service.ts'
import type { AssetLibraryDoc } from '@/shared/data/asset-library.dto.ts'
import { assetUsage } from '@/shared/assets/asset-library.helper.ts'

vi.mock('@/shared/assets/upload.helper.ts', () => ({
  prepareAssetUpload: async () => 'data:image/png;base64,aGVsbG8=',
}))

describe('AssetLibraryService transactions', () => {
  test('the default feature library can resubscribe and upload after releasing its last listener', async () => {
    let current: AssetLibraryDoc | null = null
    const stops: ReturnType<typeof vi.fn>[] = []
    const watchDoc = vi.fn(() => {
      const stop = vi.fn()
      stops.push(stop)
      return stop
    })
    const data = {
      watchDoc,
      newId: () => 'feature-asset',
      transact: async <T>(run: (transaction: DataTransaction) => Promise<T>): Promise<T> =>
        run({
          get: async () => current,
          set: (_ref: unknown, value: AssetLibraryDoc) => {
            current = value
          },
        } as unknown as DataTransaction),
    } as unknown as DataPort
    const library = new AssetLibraryService(data, 'alice')
    const first = library.subscribe(vi.fn())
    first()
    expect(stops[0]).toHaveBeenCalledOnce()
    const second = library.subscribe(vi.fn())
    expect(watchDoc).toHaveBeenCalledTimes(2)
    expect(await library.upload({ name: 'plant.png' } as File, 'furniture')).toBe('feature-asset')
    expect(assetUsage(current!).count).toBe(1)
    second()
    expect(stops[1]).toHaveBeenCalledOnce()
  })

  test('rechecks the writer when a transaction retry finishes its read after the scope closes', async () => {
    let open = true
    let stored: AssetLibraryDoc | null = null
    let staged: AssetLibraryDoc | null = null
    const retry = Promise.withResolvers<AssetLibraryDoc | null>()
    const get = vi.fn().mockResolvedValueOnce(null).mockReturnValueOnce(retry.promise)
    const set = vi.fn((_ref: unknown, value: AssetLibraryDoc) => {
      staged = value
    })
    const transaction = { get, set } as unknown as DataTransaction
    const data = {
      newId: () => 'pending-asset',
      transact: async <T>(run: (transaction: DataTransaction) => Promise<T>): Promise<T> => {
        await run(transaction)
        staged = null
        const result = await run(transaction)
        stored = staged
        return result
      },
    } as unknown as DataPort
    const library = new AssetLibraryService(data, 'alice', () => {
      if (!open) throw new Error('The writer scope is closed.')
    })
    const uploading = library.upload({ name: 'plant.png' } as File, 'furniture')
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(2))
    open = false
    retry.resolve(null)
    await expect(uploading).rejects.toThrow('scope is closed')
    expect(set).toHaveBeenCalledOnce()
    expect(stored).toBeNull()
  })

  test('concurrent uploads share the hard slot limit and cannot overwrite each other', async () => {
    let current: AssetLibraryDoc | null = null
    let nextId = 0
    let queue = Promise.resolve()
    const data = {
      newId: () => `asset-${nextId++}`,
      transact: <T>(run: (transaction: DataTransaction) => Promise<T>): Promise<T> => {
        const result = queue.then(() =>
          run({
            get: async () => current,
            set: (_ref: unknown, value: AssetLibraryDoc) => {
              current = { ...value, updatedAt: 1 }
            },
          } as unknown as DataTransaction),
        )
        queue = result.then(
          () => {},
          () => {},
        )
        return result
      },
    } as unknown as DataPort
    const first = new AssetLibraryService(data, 'alice')
    const second = new AssetLibraryService(data, 'alice')
    const file = { name: 'plant.png' } as File
    const uploads = await Promise.allSettled(
      Array.from({ length: 10 }, (_, index) =>
        (index % 2 ? first : second).upload(file, 'furniture'),
      ),
    )
    expect(uploads.filter((result) => result.status === 'fulfilled')).toHaveLength(8)
    expect(assetUsage(current!).count).toBe(8)
    expect(new Set(Object.values(current!.slots).map((slot) => slot!.id)).size).toBe(8)
    await first.remove('0', 'asset-0')
    expect(assetUsage(current!).count).toBe(7)
    await second.upload(file, 'background')
    expect(assetUsage(current!).count).toBe(8)
    await expect(first.remove('0', 'asset-0')).rejects.toThrow('changed')
    expect(assetUsage(current!).count).toBe(8)
  })
})

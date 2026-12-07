import { describe, expect, test, vi } from 'vitest'
import type { DataPort, DataTransaction } from '@/kernel/ports/data.port.ts'
import { AssetLibraryService } from '@/kernel/host/asset-library.service.ts'
import type { AssetLibraryDoc } from '@/shared/data/asset-library.dto.ts'
import { assetUsage } from '@/shared/assets/asset-library.helper.ts'

vi.mock('@/shared/assets/upload.helper.ts', () => ({
  prepareAssetUpload: async () => 'data:image/png;base64,aGVsbG8=',
}))

describe('AssetLibraryService transactions', () => {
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

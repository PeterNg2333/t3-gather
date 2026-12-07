import { describe, expect, test } from 'vitest'
import {
  addAsset,
  assetUsage,
  emptyAssetLibrary,
  removeAsset,
  resolveAsset,
} from '@/shared/assets/asset-library.helper.ts'
import {
  ASSET_QUOTA,
  AssetLibraryDocSchema,
  type AssetSlot,
} from '@/shared/data/asset-library.dto.ts'
import { actionFrame, actionName, AVATAR_ACTIONS } from '@/shared/assets/action-pattern.helper.ts'

const asset = (id: string): AssetSlot => ({
  id,
  name: 'Plant',
  kind: 'furniture',
  imageUrl: 'data:image/png;base64,aGVsbG8=',
})

describe('bounded personal asset library', () => {
  test('fills exactly eight slots and deletion releases a slot without reviving stale references', () => {
    let library = emptyAssetLibrary()
    for (let index = 0; index < 8; index++)
      library = addAsset(library, asset(`asset-${index}`), index).library
    expect(assetUsage(library).count).toBe(8)
    expect(() => addAsset(library, asset('overflow'), 9)).toThrow('full')
    const reduced = removeAsset(library, '3', 10)
    expect(assetUsage(reduced).count).toBe(7)
    const replacement = addAsset(reduced, asset('new-asset'), 11)
    expect(replacement.slotId).toBe('3')
    expect(resolveAsset(replacement.library, 'asset-3')).toBeUndefined()
    expect(resolveAsset(replacement.library, 'new-asset')?.name).toBe('Plant')
    expect(library.slots['3']?.id).toBe('asset-3')
  })
  test('rejects arbitrary extra slots and oversized image payloads', () => {
    expect(
      AssetLibraryDocSchema.safeParse({ slots: { '8': asset('extra') }, updatedAt: 1 }).success,
    ).toBe(false)
    expect(() =>
      addAsset(
        emptyAssetLibrary(),
        {
          ...asset('large'),
          imageUrl: `data:image/png;base64,${'A'.repeat(ASSET_QUOTA.imageLength)}`,
        },
        1,
      ),
    ).toThrow()
  })
})

test('action pattern maps normal movement and interactions into a complete 20-frame sheet', () => {
  expect(actionName('watering')).toBe('farm')
  expect(actionName('farm')).toBe('farm')
  expect(actionName('working')).toBe('farm')
  expect(actionName('seated')).toBe('interact')
  expect(actionName('celebrating')).toBe('celebrate')
  expect(actionName('watering', true)).toBe('walk')
  const frames = AVATAR_ACTIONS.flatMap((action) =>
    Array.from({ length: 4 }, (_, index) =>
      actionFrame(action, index * (action === 'idle' ? 260 : 140)),
    ),
  )
  expect(frames).toEqual(Array.from({ length: 20 }, (_, index) => index))
})

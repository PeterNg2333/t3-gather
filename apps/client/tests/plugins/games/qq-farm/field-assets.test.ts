import { expect, test } from 'vitest'
import { FARM_FIELD_ASSETS } from '@/plugins/games/qq-farm/scene/field-assets.helper.ts'
import { FARM_ASSET_MANIFEST, cropAssetKey } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { validateManifest } from '@/shared/assets/manifest.dto.ts'

test('field loading preserves every crop stage while excluding HTML-only production art', () => {
  expect(validateManifest(FARM_FIELD_ASSETS)).toEqual([])
  for (const cropId of CROP_IDS) {
    for (const stage of ['seed', 'sprout', 'growing', 'mature', 'withered'] as const) {
      const key = cropAssetKey(cropId, stage)
      expect(key).not.toBeNull()
      expect(FARM_FIELD_ASSETS.assets[key!]).toBeDefined()
    }
    const harvestKey = `${cropId}-harvest`
    if (FARM_ASSET_MANIFEST.assets[harvestKey])
      expect(FARM_FIELD_ASSETS.assets[harvestKey]).toBeDefined()
  }
  expect(FARM_FIELD_ASSETS.assets['actor-cow-walk']).toBeUndefined()
  expect(FARM_FIELD_ASSETS.assets['workshop-scene']).toBeUndefined()
  expect(FARM_FIELD_ASSETS.assets['meadow-wide']).toBeDefined()
  expect(Object.keys(FARM_FIELD_ASSETS.assets).length).toBeLessThan(
    Object.keys(FARM_ASSET_MANIFEST.assets).length,
  )
})

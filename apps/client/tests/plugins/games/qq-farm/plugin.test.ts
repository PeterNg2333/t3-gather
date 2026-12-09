import { describe, expect, test } from 'vitest'
import { createKernel } from '@/kernel/sdk.ts'
import {
  FARM_ASSET_MANIFEST,
  FARM_ASSET_URLS,
  cropAssetKey,
  soilAssetKey,
} from '@/plugins/games/qq-farm/assets.manifest.ts'
import { CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { SOIL_TIER_ORDER } from '@/plugins/games/qq-farm/model/land.catalog.ts'
import qqFarmPlugin from '@/plugins/games/qq-farm/plugin.ts'
import { validateManifest } from '@/shared/assets/manifest.dto.ts'
import { SHARED_PATTERNS } from '@/shared/constants.ts'

describe('qq-farm plugin manifest and assets', () => {
  test('registers cleanly in PluginHost as a scene game with lazy overlay', () => {
    const { host } = createKernel({ initialSkinId: 'default' })
    host.boot([qqFarmPlugin])

    const state = host.getState()
    expect(state.failed).toEqual([])
    expect(state.games['qq-farm']).toBeDefined()
    expect(qqFarmPlugin.kind).toBe('game')
    expect(qqFarmPlugin.layout).toBe('scene')
    expect(qqFarmPlugin.defaultRoomId).toBe('team-farm')
    expect(qqFarmPlugin.supportsInvite).toBe(true)
    if (qqFarmPlugin.layout === 'scene') {
      expect(typeof qqFarmPlugin.load).toBe('function')
      expect(qqFarmPlugin.overlay).toBeDefined()
    }
  })

  test('validates all 24 crop assets and excludes the decorative field background', () => {
    expect(validateManifest(FARM_ASSET_MANIFEST)).toEqual([])
    const keys = Object.keys(FARM_ASSET_URLS)
    expect(keys).not.toContain('background')
    for (const key of keys) {
      expect(SHARED_PATTERNS.assetKey.test(key)).toBe(true)
      expect(FARM_ASSET_MANIFEST.assets[key]?.kind).toBe('image')
    }

    for (const tier of SOIL_TIER_ORDER) {
      expect(FARM_ASSET_MANIFEST.assets[soilAssetKey(tier, true)]).toBeDefined()
    }
    expect(FARM_ASSET_MANIFEST.assets[soilAssetKey('ordinary', false)]).toBeDefined()

    for (const cropId of CROP_IDS) {
      for (const stage of ['seed', 'sprout', 'growing', 'mature', 'withered'] as const) {
        const key = cropAssetKey(cropId, stage)
        expect(key).not.toBeNull()
        expect(FARM_ASSET_MANIFEST.assets[key!]).toBeDefined()
      }
    }
  })
})

import type { AssetManifest } from '@/kernel/sdk.ts'
import { FARM_ASSET_MANIFEST } from '../assets.manifest.ts'
import type { FarmAssetKey } from '../assets.manifest.ts'
import { CROP_IDS } from '../model/crops.catalog.ts'
import { CLASSIC_TOOL_ART } from './classic-tool-art.catalog.ts'

const FIELD_ASSET_KEYS = new Set<FarmAssetKey>([
  'meadow-wide',
  'crop-seed',
  'crop-withered',
  'basket',
  'state-dry',
  'state-weeds',
  'state-pests',
  'state-fertilizer',
])

const FARM_FIELD_ASSETS: AssetManifest = {
  assets: {
    'icon-water': { kind: 'image', url: CLASSIC_TOOL_ART.water },
    'icon-weed': { kind: 'image', url: CLASSIC_TOOL_ART.weed },
    'icon-spray': { kind: 'image', url: CLASSIC_TOOL_ART.spray },
    'icon-shovel': { kind: 'image', url: CLASSIC_TOOL_ART.shovel },
    ...Object.fromEntries(
      Object.entries(FARM_ASSET_MANIFEST.assets).filter(
        ([key]) =>
          FIELD_ASSET_KEYS.has(key as FarmAssetKey) ||
          CROP_IDS.some((cropId) => key.startsWith(`${cropId}-`)),
      ),
    ),
  },
}

export { FARM_FIELD_ASSETS }

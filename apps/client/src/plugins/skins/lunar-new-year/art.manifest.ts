import type { AssetManifest, AssetRef } from '@/shared/assets/manifest.dto.ts'

const urls = import.meta.glob<string>('./assets/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
})

const LUNAR_ART_KEYS = [
  'tile-meadow',
  'cny-plaza-lantern',
  'cny-blossom-tree',
  'cny-lantern-planter',
  'slot-lunar-festival',
] as const

const lunarNewYearManifest: AssetManifest = {
  assets: Object.fromEntries(
    LUNAR_ART_KEYS.map((key) => [
      key,
      { kind: 'image', url: urls[`./assets/${key}.webp`], filter: 'smooth' },
    ]),
  ),
}

const lunarNewYearObjects: Record<string, AssetRef> = {
  'plaza-fountain': { asset: 'cny-plaza-lantern' },
  'cherry-tree': { asset: 'cny-blossom-tree' },
  'tree-ginkgo': { asset: 'cny-blossom-tree' },
  'flower-planter': { asset: 'cny-lantern-planter' },
  'slot-lunar-festival': { asset: 'slot-lunar-festival' },
}

export { lunarNewYearManifest, lunarNewYearObjects }

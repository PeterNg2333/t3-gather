import type { AssetManifest, AssetRef } from '@/shared/assets/manifest.dto.ts'

const urls = import.meta.glob<string>('./assets/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
})

const CHRISTMAS_ART_KEYS = [
  'tile-snow',
  'tree-snow-pine',
  'christmas-plaza-tree',
  'christmas-snowman',
] as const

const christmasManifest: AssetManifest = {
  assets: Object.fromEntries(
    CHRISTMAS_ART_KEYS.map((key) => [
      key,
      { kind: 'image', url: urls[`./assets/${key}.webp`], filter: 'smooth' },
    ]),
  ),
}

const christmasFloors: Record<string, AssetRef> = {
  'floor-hall': { asset: 'tile-snow' },
  'floor-grass': { asset: 'tile-snow' },
  'floor-lawn': { asset: 'tile-snow' },
  'floor-road-h': { asset: 'tile-snow' },
  'floor-road-v': { asset: 'tile-snow' },
  'floor-river': { asset: 'tile-snow' },
  'floor-bridge': { asset: 'tile-snow' },
}

const christmasObjects: Record<string, AssetRef> = {
  'tree-snow-pine': { asset: 'tree-snow-pine' },
  'cherry-tree': { asset: 'tree-snow-pine' },
  'tree-ginkgo': { asset: 'tree-snow-pine' },
  'plaza-fountain': { asset: 'christmas-plaza-tree' },
  'flower-planter': { asset: 'christmas-snowman' },
}

export { christmasFloors, christmasManifest, christmasObjects }

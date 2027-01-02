import { defineSkin } from '@/kernel/sdk.ts'
import { lunarNewYearManifest, lunarNewYearObjects } from './art.manifest.ts'
import { LUNAR_NEW_YEAR_SKIN_CONFIG } from './constants.ts'

const lunarNewYearSkin = defineSkin({
  kind: 'skin',
  id: LUNAR_NEW_YEAR_SKIN_CONFIG.id,
  name: LUNAR_NEW_YEAR_SKIN_CONFIG.name,
  availableUntil: LUNAR_NEW_YEAR_SKIN_CONFIG.availableUntil,
  defaultWhileActive: true,
  tokens: LUNAR_NEW_YEAR_SKIN_CONFIG.tokens,
  lobby: {
    tileSize: LUNAR_NEW_YEAR_SKIN_CONFIG.tileSize,
    manifest: lunarNewYearManifest,
    floor: { asset: 'tile-meadow' },
    inheritFallbackChunks: true,
    wall: { asset: 'tile-meadow' },
    wallFace: { asset: 'tile-meadow' },
    wallHeight: 0,
    portal: { asset: 'cny-plaza-lantern' },
    objects: lunarNewYearObjects,
    environment: {
      seasonOverride: 'spring',
      terrain: {
        turfColor: '#8eb158',
        trailColor: '#d9b583',
        waterTint: '#4aa5b8',
      },
      weather: {
        shape: 'petal',
        density: 58,
        windX: 0.011,
        fallSpeed: 0.022,
        sway: 0.024,
        alpha: 0.86,
        colors: ['#ff9ebc', '#ffd166', '#ff5964', '#fff0b8'],
        atmosphere: {
          tint: '#ff9436',
          opacity: 0.06,
          pulse: 0.02,
        },
      },
      treeMap: {
        'cherry-tree': 'cny-blossom-tree',
        'tree-ginkgo': 'cny-blossom-tree',
      },
      objectTints: {
        bamboo: '#ffe9a8',
        tree: '#ffd9b3',
      },
      landmarkLights: {
        palette: ['#ff3b30', '#ffd166', '#ff7b00', '#ffe88a'],
        replaceFountainSpray: true,
        treeAssets: ['cherry-tree', 'tree-ginkgo', 'tree'],
      },
    },
    zoom: LUNAR_NEW_YEAR_SKIN_CONFIG.zoom,
    background: LUNAR_NEW_YEAR_SKIN_CONFIG.background,
    nameTag: LUNAR_NEW_YEAR_SKIN_CONFIG.nameTag,
  },
})

export default lunarNewYearSkin

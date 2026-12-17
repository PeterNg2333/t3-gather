import { defineSkin } from '@/kernel/sdk.ts'
import { christmasFloors, christmasManifest, christmasObjects } from './art.manifest.ts'
import { CHRISTMAS_SKIN_CONFIG } from './constants.ts'

const christmasSkin = defineSkin({
  kind: 'skin',
  id: CHRISTMAS_SKIN_CONFIG.id,
  name: CHRISTMAS_SKIN_CONFIG.name,
  availableUntil: CHRISTMAS_SKIN_CONFIG.availableUntil,
  defaultWhileActive: true,
  tokens: CHRISTMAS_SKIN_CONFIG.tokens,
  lobby: {
    tileSize: CHRISTMAS_SKIN_CONFIG.tileSize,
    manifest: christmasManifest,
    floor: { asset: 'tile-snow' },
    floors: christmasFloors,
    inheritFallbackChunks: true,
    wall: { asset: 'tile-snow' },
    wallFace: { asset: 'tile-snow' },
    wallHeight: 0,
    portal: { asset: 'christmas-plaza-tree' },
    objects: christmasObjects,
    environment: {
      seasonOverride: 'winter',
      hideMeadowBlades: true,
      terrain: {
        waterTint: '#4f8db8',
        freezeNearshore: true,
      },
      surface: {
        palette: {
          base: '#ebf4fc',
          shadow: '#b0cce8',
          trailWall: '#8eaeda',
          trailFloor: '#d0e0f3',
          trailRim: '#f4f9ff',
        },
        roadDusting: { opacity: 0.72 },
        seaIce: {
          enabled: true,
          color: '#a8daf2',
          glintColor: '#f2fbff',
          rockColor: '#92a6b4',
        },
        footprints: {
          enabled: true,
          color: '#88a9c4',
          puffColor: '#e8f6ff',
        },
        carve: {
          by: ['fire'],
          restoreBy: ['snow'],
          wallColor: '#8baede',
          floorColor: '#c6ddf2',
          puffColor: '#ffffff',
        },
      },
      floorEffects: {
        'floor-grass': { speedMultiplier: 0.72 },
        'floor-lawn': { speedMultiplier: 0.72 },
        'floor-hall': { speedMultiplier: 0.72 },
        'floor-river': { contactReaction: 'freeze' },
      },
      weather: {
        shape: 'dot',
        density: 96,
        windX: 0.008,
        fallSpeed: 0.036,
        sway: 0.018,
        alpha: 0.9,
        colors: ['#ffffff', '#eaf7ff', '#d8eefc'],
      },
      treeMap: {
        tree: 'tree-winter',
        'cherry-tree': 'tree-snow-pine',
        'tree-ginkgo': 'tree-snow-pine',
      },
      objectTints: {
        bamboo: '#daf0ff',
      },
      landmarkLights: {
        palette: ['#ffd166', '#ff5964', '#4ade80', '#fff3b0'],
        replaceFountainSpray: true,
        treeAssets: ['cherry-tree', 'tree-ginkgo'],
      },
    },
    zoom: CHRISTMAS_SKIN_CONFIG.zoom,
    background: CHRISTMAS_SKIN_CONFIG.background,
    nameTag: CHRISTMAS_SKIN_CONFIG.nameTag,
  },
})

export default christmasSkin

import type { AssetManifest, AssetRef, AssetSource } from '@/shared/assets/manifest.dto.ts'
import type { LobbyFloorChunk } from '@/shared/lobby/theme.dto.ts'

const urls = import.meta.glob<string>('./assets/*.{png,webp}', {
  eager: true,
  query: '?url',
  import: 'default',
})

const PIXEL_FLOOR_KEYS = ['hall', 'carpet', 'lounge', 'meeting', 'grass'] as const
const HD_WEBP_KEYS = [
  'tile-meadow',
  'floor-hall-hd',
  'wall-face-hd',
  'wall-top-hd',
  'chunk-road-h',
  'chunk-road-v',
  'chunk-creek-head',
  'chunk-creek-v',
  'chunk-office-cap-left',
  'chunk-office-bay-left',
  'chunk-office-center',
  'chunk-office-bay-right',
  'chunk-office-cap-right',
  'alpine-ridge',
  'chunk-plaza',
  'chunk-arena',
  'bridge-wood',
  'bridge-stones',
] as const
const HD_OBJECT_KEYS = [
  'desk-pc',
  'desk-design',
  'desk-boba',
  'desk-pm',
  'desk-cx',
  'desk-ultrawide',
  'chair',
  'meeting-table',
  'round-table',
  'coffee-counter',
  'sofa',
  'armchair',
  'water-cooler',
  'rug',
  'plant-tall',
  'plant-small',
  'tree',
  'tree-winter',
  'bamboo',
  'tree-autumn',
  'cherry-tree',
  'plaza-fountain',
  'cafe-umbrella',
  'gachapon',
  'notice-board',
  'flower-planter',
  'treehouse',
  'picnic-blanket',
  'slot-farm-barn',
  'slot-holdem-tavern',
  'cottage-wood',
  'cottage-mushroom',
  'warp-signpost',
] as const
const PIXEL_OBJECT_KEYS = [
  'desk-plain',
  'bookshelf',
  'whiteboard',
  'aquarium',
  'ping-pong',
  'window',
] as const
const AVATAR_KEYS = Array.from({ length: 8 }, (_, index) => `avatar-${index + 1}`)

const sheet = (
  key: string,
  frameWidth: number,
  frameHeight: number,
  frameCount: number,
): AssetSource => ({
  kind: 'spritesheet',
  url: urls[`./assets/${key}.png`],
  frameWidth,
  frameHeight,
  frameCount,
  filter: 'pixel',
})

const officeManifest: AssetManifest = {
  assets: {
    ...Object.fromEntries(
      [
        ...PIXEL_FLOOR_KEYS.map((key) => `floor-${key}`),
        ...PIXEL_OBJECT_KEYS,
        'wall',
        'wall-face',
      ].map((key) => [key, { kind: 'image', url: urls[`./assets/${key}.png`], filter: 'pixel' }]),
    ),
    ...Object.fromEntries(
      [...HD_WEBP_KEYS, ...HD_OBJECT_KEYS].map((key) => [
        key,
        { kind: 'image', url: urls[`./assets/${key}.webp`], filter: 'smooth' },
      ]),
    ),
    'lobby-cat': { kind: 'image', url: urls['./assets/lobby-cat.png'], filter: 'smooth' },
    'portal-base': { kind: 'image', url: urls['./assets/portal-base.png'], filter: 'smooth' },
    ...Object.fromEntries(AVATAR_KEYS.map((key) => [key, sheet(key, 32, 48, 12)])),
    'avatar-default': { kind: 'image', url: urls['./assets/avatar-default.png'], filter: 'pixel' },
    'portal-farm': sheet('portal-farm', 64, 64, 4),
    'portal-art': sheet('portal-sheet', 64, 64, 4),
    ...Object.fromEntries(
      ['fire', 'water', 'snow'].flatMap((kind) => [
        [`projectile-${kind}`, sheet(`projectile-${kind}`, 24, 24, 4)],
        [`impact-${kind}`, sheet(`impact-${kind}`, 48, 48, 4)],
      ]),
    ),
  },
  animations: {
    'portal-spin': { frames: { asset: 'portal-farm', start: 0, end: 3 }, frameRate: 8 },
    'portal-art-spin': { frames: { asset: 'portal-art', start: 0, end: 3 }, frameRate: 8 },
    ...Object.fromEntries(
      ['fire', 'water', 'snow'].flatMap((kind) => [
        [
          `projectile-${kind}`,
          { frames: { asset: `projectile-${kind}`, start: 0, end: 3 }, frameRate: 10 },
        ],
        [
          `impact-${kind}`,
          { frames: { asset: `impact-${kind}`, start: 0, end: 3 }, frameRate: 14, repeat: 0 },
        ],
      ]),
    ),
  },
}

const officeFloors: Record<string, AssetRef> = {
  'floor-hall': { asset: 'tile-meadow' },
  'floor-grass': { asset: 'tile-meadow' },
  'floor-road-h': { asset: 'tile-meadow' },
  'floor-road-v': { asset: 'tile-meadow' },
  'floor-carpet': { asset: 'floor-carpet' },
  'floor-meeting': { asset: 'floor-meeting' },
  'floor-lounge': { asset: 'floor-lounge' },
  'floor-river': { asset: 'tile-meadow' },
  'floor-bridge': { asset: 'tile-meadow' },
}

const roadSegmentH = (x: number, w: number): LobbyFloorChunk => ({
  asset: { asset: 'chunk-road-h' },
  x,
  y: 17.85,
  w,
  h: 2.3,
})

const creekSegmentV = (y: number): LobbyFloorChunk => ({
  asset: { asset: 'chunk-creek-v' },
  x: 32.4,
  y,
  w: 3.2,
  h: 4,
})

const officeWall = (panel: string, x: number, w: number, left = 0, right = w): LobbyFloorChunk => ({
  asset: { asset: 'chunk-office-' + panel },
  x,
  y: 0.4,
  w,
  h: 13.4,
  clip: [
    { x: left, y: 0.89, w: right - left, h: 11.68 },
    ...(panel === 'center' ? [{ x: 3.14, y: 12.4, w: 3.72, h: 0.63 }] : []),
  ],
})

const officeChunks: readonly LobbyFloorChunk[] = [
  { asset: { asset: 'alpine-ridge' }, x: 46.7, y: 0.65, w: 13.1, h: 9.4 },
  roadSegmentH(0, 4),
  roadSegmentH(4, 3),
  roadSegmentH(7, 3),
  roadSegmentH(10, 3),
  roadSegmentH(13, 3),
  roadSegmentH(16, 3),
  roadSegmentH(29, 1.8),
  roadSegmentH(30.8, 1.8),
  roadSegmentH(35.4, 2.9),
  roadSegmentH(38.3, 2.9),
  roadSegmentH(41.2, 2.9),
  roadSegmentH(44.1, 2.9),
  { asset: { asset: 'chunk-road-v' }, x: 22.85, y: 12.8, w: 2.3, h: 1.25 },
  { asset: { asset: 'chunk-road-v' }, x: 22.85, y: 23.95, w: 2.3, h: 1.45 },
  { asset: { asset: 'chunk-creek-head' }, x: 32.4, y: 12.7, w: 3.2, h: 3.35 },
  creekSegmentV(16),
  creekSegmentV(20),
  creekSegmentV(24),
  creekSegmentV(28),
  creekSegmentV(32),
  officeWall('cap-left', 3.3, 1.7, 0.82),
  officeWall('bay-left', 5, 7),
  officeWall('bay-left', 12, 7),
  officeWall('center', 19, 10),
  officeWall('bay-right', 29, 7),
  officeWall('bay-right', 36, 7),
  officeWall('cap-right', 43, 1.7, 0, 0.89),
  {
    asset: { asset: 'chunk-plaza' },
    x: 19,
    y: 14,
    w: 10,
    h: 10,
    clip: [
      { x: 1.92, y: 1.92, w: 6.16, h: 6.16, radius: 3.08 },
      { x: 0, y: 3.84, w: 10, h: 2.32 },
      { x: 3.84, y: 0, w: 2.32, h: 10 },
    ],
  },
  { asset: { asset: 'chunk-arena' }, x: 15, y: 24, w: 18, h: 11 },
  { asset: { asset: 'bridge-wood' }, x: 32, y: 17.5, w: 4, h: 3.1 },
  { asset: { asset: 'bridge-stones' }, x: 32, y: 28, w: 4, h: 2 },
]

const officeObjects: Record<string, AssetRef> = {
  ...Object.fromEntries(
    [...PIXEL_OBJECT_KEYS, ...HD_OBJECT_KEYS].map((key) => [key, { asset: key }]),
  ),
  'lobby-cat': { asset: 'lobby-cat' },
}

const officeAvatars: Record<string, AssetRef> = Object.fromEntries(
  AVATAR_KEYS.map((key) => [key, { asset: key }]),
)
officeAvatars.default = officeAvatars['avatar-1']

const officeAppearanceAssets: Record<string, AssetSource> = Object.fromEntries(
  (['down', 'up', 'right'] as const).map((direction) => [
    `appearance-avatar-one-${direction}`,
    {
      kind: 'image',
      url: urls[`./assets/appearance-avatar-one-${direction}.png`],
      filter: 'pixel',
    },
  ]),
)

export {
  officeAppearanceAssets,
  officeAvatars,
  officeChunks,
  officeFloors,
  officeManifest,
  officeObjects,
}

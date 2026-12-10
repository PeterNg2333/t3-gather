import type { AssetManifest, AssetRef, AssetSource } from '@/shared/assets/manifest.dto.ts'
import type { LobbyFloorChunk } from '@/shared/lobby/theme.dto.ts'

const urls = import.meta.glob<string>('./assets/*.{png,webp}', {
  eager: true,
  query: '?url',
  import: 'default',
})

const FLOOR_KEYS = ['hall', 'carpet', 'lounge', 'meeting', 'grass'] as const
const HD_WEBP_KEYS = [
  'floor-hall-hd',
  'wall-face-hd',
  'wall-top-hd',
  'chunk-office-product',
  'chunk-office-cx',
  'chunk-lounge',
  'chunk-cafe',
  'chunk-garden',
  'chunk-workshop',
  'chunk-arena',
  'chunk-bases',
] as const
const OBJECT_KEYS = [
  'desk-pc',
  'desk-plain',
  'round-table',
  'meeting-table',
  'sofa',
  'coffee-counter',
  'chair',
  'armchair',
  'plant-small',
  'plant-tall',
  'water-cooler',
  'bookshelf',
  'whiteboard',
  'aquarium',
  'ping-pong',
  'tree',
  'rug',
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
      [...FLOOR_KEYS.map((key) => `floor-${key}`), ...OBJECT_KEYS, 'wall', 'wall-face'].map(
        (key) => [key, { kind: 'image', url: urls[`./assets/${key}.png`], filter: 'pixel' }],
      ),
    ),
    ...Object.fromEntries(
      HD_WEBP_KEYS.map((key) => [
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

const officeFloors: Record<string, AssetRef> = Object.fromEntries(
  FLOOR_KEYS.map((key) => [`floor-${key}`, { asset: `floor-${key}` }]),
)
const officeChunks: readonly LobbyFloorChunk[] = [
  { asset: { asset: 'chunk-office-product' }, x: 1, y: 1, w: 15, h: 5 },
  { asset: { asset: 'chunk-office-cx' }, x: 17, y: 1, w: 14, h: 5 },
  { asset: { asset: 'chunk-lounge' }, x: 1, y: 10, w: 9, h: 5 },
  { asset: { asset: 'chunk-cafe' }, x: 11, y: 10, w: 10, h: 5 },
  { asset: { asset: 'chunk-garden' }, x: 22, y: 10, w: 9, h: 5 },
  { asset: { asset: 'chunk-workshop' }, x: 1, y: 16, w: 9, h: 6 },
  { asset: { asset: 'chunk-arena' }, x: 11, y: 17, w: 10, h: 5 },
  { asset: { asset: 'chunk-bases' }, x: 22, y: 16, w: 9, h: 6 },
]
const officeObjects: Record<string, AssetRef> = {
  ...Object.fromEntries(OBJECT_KEYS.map((key) => [key, { asset: key }])),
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

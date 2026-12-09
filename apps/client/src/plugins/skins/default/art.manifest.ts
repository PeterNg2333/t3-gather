import type { AssetManifest, AssetRef, AssetSource } from '@/shared/assets/manifest.dto.ts'

const urls = import.meta.glob<string>('./assets/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
})

const FLOOR_KEYS = ['hall', 'carpet', 'lounge', 'meeting', 'grass'] as const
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
    ...Object.fromEntries(AVATAR_KEYS.map((key) => [key, sheet(key, 32, 48, 12)])),
    'avatar-default': { kind: 'image', url: urls['./assets/avatar-default.png'], filter: 'pixel' },
    'portal-farm': sheet('portal-farm', 64, 64, 4),
    ...Object.fromEntries(
      ['fire', 'water', 'snow'].flatMap((kind) => [
        [`projectile-${kind}`, sheet(`projectile-${kind}`, 24, 24, 4)],
        [`impact-${kind}`, sheet(`impact-${kind}`, 48, 48, 4)],
      ]),
    ),
  },
  animations: {
    'portal-spin': { frames: { asset: 'portal-farm', start: 0, end: 3 }, frameRate: 8 },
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
const officeObjects: Record<string, AssetRef> = Object.fromEntries(
  OBJECT_KEYS.map((key) => [key, { asset: key }]),
)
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

export { officeAppearanceAssets, officeAvatars, officeFloors, officeManifest, officeObjects }

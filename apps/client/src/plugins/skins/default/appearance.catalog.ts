import type { AppearanceManifest } from '@/shared/assets/appearance-package.dto.ts'

const frame = (facing: 'down' | 'up' | 'right', column: number, durationMs: number) => ({
  payloadId: `avatar-${facing}`,
  cropRect: { x: column * 32, y: 0, w: 32, h: 48 },
  sourceSize: { w: 32, h: 48 },
  sourceOffset: { x: 0, y: 0 },
  footAnchor: { x: 16, y: 46 },
  durationMs,
})

const officeAppearance: AppearanceManifest = {
  schemaVersion: 1,
  source: 'official',
  packageId: 'studio-avatar-one',
  versionId: 'v1',
  name: 'Studio Avatar',
  style: 'pixel',
  renderer: 'sprite',
  canvasSize: { w: 32, h: 48 },
  displayHeightTiles: 1.5,
  thumbnailId: 'thumbnail',
  payloads: [
    {
      id: 'avatar-down',
      layer: 'base',
      assetKey: 'appearance-avatar-one-down',
      mime: 'image/png',
      byteLength: 3067,
      width: 96,
      height: 48,
      sha256: 'c62870442f9e140a519c4a4207021d52f7404ea2c7ea440ea99c971fc345739c',
    },
    {
      id: 'avatar-up',
      layer: 'base',
      assetKey: 'appearance-avatar-one-up',
      mime: 'image/png',
      byteLength: 2842,
      width: 96,
      height: 48,
      sha256: '1b6ff11f35e6ce51517ef9a4cfea576c33e003968b38290fb3886f4309b41d83',
    },
    {
      id: 'avatar-right',
      layer: 'base',
      assetKey: 'appearance-avatar-one-right',
      mime: 'image/png',
      byteLength: 2986,
      width: 96,
      height: 48,
      sha256: '4ab89f8b7be39017ed8d7547c533f42a5ee701e347bfa774f496d1c6263aaedc',
    },
    {
      id: 'thumbnail',
      layer: 'thumbnail',
      assetKey: 'avatar-default',
      mime: 'image/png',
      byteLength: 3718,
      width: 64,
      height: 64,
      sha256: '4a8f7b612040a5a48596c188ed71f9f45c4a4fb722b22144bc44051e3a72a837',
    },
  ],
  clips: {
    idle: {
      down: { loop: true, base: [frame('down', 1, 600)] },
      up: { loop: true, base: [frame('up', 1, 600)] },
      right: { loop: true, base: [frame('right', 1, 600)] },
      left: { mirrorOf: 'right' },
    },
    walk: {
      down: { loop: true, base: [0, 1, 2].map((column) => frame('down', column, 140)) },
      up: { loop: true, base: [0, 1, 2].map((column) => frame('up', column, 140)) },
      right: { loop: true, base: [0, 1, 2].map((column) => frame('right', column, 140)) },
      left: { mirrorOf: 'right' },
    },
  },
}

export { officeAppearance }

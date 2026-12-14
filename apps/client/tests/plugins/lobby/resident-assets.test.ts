import { describe, expect, test } from 'vitest'
import { validateManifest } from '@/shared/assets/manifest.dto.ts'
import { residentManifest } from '@/plugins/lobby/resident-assets.helper.ts'

describe('resident avatar assets', () => {
  test('loads only referenced avatars and directional animation frames, without world art', () => {
    const manifest = residentManifest({
      avatars: {
        default: { asset: 'still' },
        walker: {
          down: { animation: 'walk' },
          left: { asset: 'still' },
          right: { asset: 'still' },
          up: { animation: 'walk' },
        },
      },
      manifest: {
        assets: {
          still: { kind: 'image', url: '/still.png' },
          steps: {
            kind: 'spritesheet',
            url: '/walk.png',
            frameWidth: 32,
            frameHeight: 48,
            frameCount: 12,
          },
          floor: { kind: 'image', url: '/large-world.webp' },
        },
        animations: {
          walk: { frames: { asset: 'steps', start: 0, end: 2 }, frameRate: 8 },
          world: { frames: [{ asset: 'floor' }], frameRate: 1 },
        },
      },
    })
    expect(Object.keys(manifest.assets).sort()).toEqual(['steps', 'still'])
    expect(Object.keys(manifest.animations ?? {})).toEqual(['walk'])
    expect(validateManifest(manifest)).toEqual([])
  })

  test('includes all array frames in avatar animations and accepts no avatar art', () => {
    const manifest = residentManifest({
      avatars: { default: { animation: 'wave' } },
      manifest: {
        assets: {
          first: { kind: 'image', url: '/1.png' },
          second: { kind: 'image', url: '/2.png' },
        },
        animations: { wave: { frames: [{ asset: 'first' }, { asset: 'second' }], frameRate: 2 } },
      },
    })
    expect(Object.keys(manifest.assets)).toEqual(['first', 'second'])
    expect(validateManifest(manifest)).toEqual([])
    expect(residentManifest({ manifest: { assets: {} } })).toEqual({ assets: {}, animations: {} })
  })
})

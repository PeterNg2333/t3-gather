import { describe, expect, test } from 'vitest'
import { officeAppearance } from '@/plugins/skins/default/appearance.catalog.ts'
import type { AppearanceManifest } from '@/shared/assets/appearance-package.dto.ts'
import {
  appearanceHeight,
  appearanceScale,
  creatorHeight,
  manifestFrames,
  measureBody,
  opaqueBounds,
  wholeBody,
  type BodyFrame,
} from '@/shared/assets/appearance-size.helper.ts'

const image = {} as CanvasImageSource
const cell = (standing: boolean, lift = 0): BodyFrame => ({
  image,
  crop: { x: 0, y: 0, w: 100, h: 100 },
  lift,
  standing,
})

describe('character size', () => {
  test('uses 1.5 tiles for old members and keeps saved values between 0.5 and 3 tiles', () => {
    expect(appearanceHeight(undefined)).toBe(1.5)
    expect([-1, 0.5, 1.2, 3, 99].map(appearanceHeight)).toEqual([0.5, 0.5, 1.2, 3, 3])
  })

  test('reads only a size that the member set in Creator', () => {
    const creator = {
      source: 'personal',
      packageId: 'appearance-1',
      displayHeightTiles: 2,
    } as const
    expect(creatorHeight(creator)).toBe(2)
    expect(creatorHeight({ ...creator, displayHeightTiles: 0.8 })).toBe(0.8)
    expect(creatorHeight({ ...creator, displayHeightTiles: 1.5 })).toBeUndefined()
    expect(creatorHeight({ ...creator, source: 'official' })).toBeUndefined()
    for (const packageId of ['original-avatar', 'original-actions', 'single-image', 'action-sheet'])
      expect(creatorHeight({ ...creator, packageId })).toBeUndefined()
  })

  test('finds the visible pixels and ignores a faint edge', () => {
    const pixels = new Uint8ClampedArray(4 * 4 * 4)
    pixels[3] = 15
    pixels[(1 * 4 + 2) * 4 + 3] = 255
    pixels[(3 * 4 + 1) * 4 + 3] = 16
    expect(opaqueBounds(pixels, 4, 4)).toEqual({ x: 1, y: 1, w: 2, h: 3 })
    expect(opaqueBounds(new Uint8ClampedArray(4), 1, 1)).toBeNull()
  })

  test('gives artwork with and without transparent edges the same visible height', () => {
    const tight = measureBody([cell(true)], () => ({ x: 0, y: 0, w: 60, h: 100 }))!
    const padded = measureBody([cell(true)], () => ({ x: 35, y: 30, w: 30, h: 50 }))!
    expect(padded).toEqual({ head: 70, foot: 20, widest: 30, tallest: 50 })
    expect(appearanceScale(tight, 1.5) * 100).toBeCloseTo(1.5)
    expect(appearanceScale(padded, 1.5) * 50).toBeCloseTo(1.5)
  })

  test('keeps every pose within three tiles, also when only an action pose is large', () => {
    const wide = measureBody([cell(true), cell(false)], (_image, crop) =>
      crop.w ? { x: 0, y: 60, w: 100, h: 40 } : null,
    )!
    expect(appearanceScale(wide, 3) * wide.widest).toBeCloseTo(3)
    expect(appearanceScale(wide, 3) * 40).toBeCloseTo(1.2)
    const heights = [50, 100]
    const tall = measureBody([cell(true), cell(false)], () => {
      const h = heights.shift()!
      return { x: 0, y: 100 - h, w: 20, h }
    })!
    expect(appearanceScale(tall, 3) * tall.tallest).toBeCloseTo(3)
    expect(appearanceScale(tall, 3) * 50).toBeCloseTo(1.5)
  })

  test('falls back to the whole canvas when no standing pose has visible pixels', () => {
    expect(measureBody([cell(true)], () => null)).toBeNull()
    expect(measureBody([cell(false)], () => ({ x: 0, y: 0, w: 10, h: 10 }))).toBeNull()
    expect(appearanceScale(wholeBody({ w: 32, h: 48 }), 1.5) * 48).toBeCloseTo(1.5)
  })

  test('measures each image cell once and skips mirrored directions', () => {
    const frames = manifestFrames(officeAppearance, () => image)
    expect(frames).toHaveLength(12)
    expect(frames.filter((frame) => frame.standing)).toHaveLength(3)
    const base = officeAppearance.clips.idle.down
    if (!('base' in base)) throw new Error('The test needs a direct clip.')
    const lifted: AppearanceManifest = {
      ...officeAppearance,
      clips: {
        idle: {
          down: {
            ...base,
            base: [
              {
                ...base.base[0],
                cropRect: { x: 0, y: 0, w: 32, h: 40 },
                sourceOffset: { x: 0, y: 2 },
              },
            ],
          },
        },
      },
    }
    expect(manifestFrames(lifted, () => image)[0]?.lift).toBe(6)
  })
})

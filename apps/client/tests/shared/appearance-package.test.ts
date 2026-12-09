import { describe, expect, test } from 'vitest'
import {
  AppearanceRefSchema,
  validateAppearanceManifest,
  type AppearanceManifest,
} from '@/shared/assets/appearance-package.dto.ts'
import { selectAppearanceFrame } from '@/shared/assets/appearance-timeline.helper.ts'
import { MemberDocSchema } from '@/shared/data/member.dto.ts'

const hash = 'a'.repeat(64)
const frame = (payloadId: string) => ({
  payloadId,
  cropRect: { x: 0, y: 0, w: 64, h: 64 },
  sourceSize: { w: 64, h: 64 },
  sourceOffset: { x: 0, y: 0 },
  footAnchor: { x: 32, y: 58 },
  durationMs: 200,
})
const clip = (payloadId: string) => ({ loop: true, base: [frame(payloadId)] })
const manifest: AppearanceManifest = {
  schemaVersion: 1,
  source: 'official',
  packageId: 'c0-pixel',
  versionId: 'v1',
  style: 'pixel',
  renderer: 'sprite',
  canvasSize: { w: 64, h: 64 },
  displayHeightTiles: 1.5,
  thumbnailId: 'thumb',
  payloads: ['down', 'up', 'right', 'thumb'].map((id) => ({
    id,
    layer: id === 'thumb' ? 'thumbnail' : 'base',
    assetKey: id === 'thumb' ? 'avatar-default' : 'avatar-1',
    mime: 'image/png',
    byteLength: 1024,
    width: 64,
    height: 64,
    sha256: hash,
  })),
  clips: {
    idle: {
      down: clip('down'),
      up: clip('up'),
      right: clip('right'),
      left: { mirrorOf: 'right' },
    },
    walk: {
      down: clip('down'),
      up: clip('up'),
      right: clip('right'),
      left: { mirrorOf: 'right' },
    },
  },
}

describe('versioned appearance contract', () => {
  test('keeps the legacy absence distinct from an explicit default reference', () => {
    expect(
      MemberDocSchema.safeParse({
        displayName: 'Alice',
        avatar: { presetId: 'avatar-1' },
        createdAt: 1,
        updatedAt: 2,
      }).success,
    ).toBe(true)
    expect(AppearanceRefSchema.safeParse({ source: 'default' }).success).toBe(true)
    expect(
      AppearanceRefSchema.safeParse({
        source: 'personal',
        ownerUid: 'alice',
        packageId: 'outfit',
        versionId: 'v2',
      }).success,
    ).toBe(true)
    expect(
      AppearanceRefSchema.safeParse({ source: 'default', packageId: 'unexpected' }).success,
    ).toBe(false)
  })

  test('accepts four effective directions from three pixel sources', () => {
    expect(validateAppearanceManifest(manifest)).toEqual([])
    expect(selectAppearanceFrame(manifest, 'walk', 'left', 0, false)).toMatchObject({
      actionId: 'walk',
      mirrored: true,
      layer: 'base',
      frame: { payloadId: 'right' },
    })
  })

  test('rejects missing required directions and mirror chains', () => {
    const withoutUp = structuredClone(manifest)
    delete withoutUp.clips.walk.up
    expect(validateAppearanceManifest(withoutUp)).toContain(
      'appearance.clips.walk.up: required clip is missing',
    )

    const mirrorCycle = structuredClone(manifest)
    mirrorCycle.clips.idle.right = { mirrorOf: 'left' }
    expect(validateAppearanceManifest(mirrorCycle)).toEqual(
      expect.arrayContaining([
        'appearance.clips.idle.left: mirror target must contain direct frames',
        'appearance.clips.idle.right: mirror target must contain direct frames',
      ]),
    )
  })

  test('keeps extra frames inside each base frame duration', () => {
    const smooth = structuredClone(manifest)
    const right = smooth.clips.walk.right
    if (!right || !('base' in right)) throw new Error('missing test clip')
    right.base = Array.from({ length: 4 }, () => frame('right'))
    smooth.payloads.push({
      id: 'extra',
      layer: 'extra',
      assetKey: 'avatar-1',
      mime: 'image/png',
      byteLength: 1024,
      width: 64,
      height: 64,
      sha256: hash,
    })
    right.extra = Array.from({ length: 4 }, () => ({
      payloadId: 'extra',
      cropRect: { x: 0, y: 0, w: 64, h: 64 },
      sourceSize: { w: 64, h: 64 },
      sourceOffset: { x: 0, y: 0 },
      footAnchor: { x: 32, y: 58 },
      splitAtMs: 100,
    }))
    expect(validateAppearanceManifest(smooth)).toEqual([])
    expect(selectAppearanceFrame(smooth, 'walk', 'right', 150, false)).toMatchObject({
      layer: 'base',
    })
    expect(selectAppearanceFrame(smooth, 'walk', 'right', 150, true)).toMatchObject({
      layer: 'extra',
    })
    expect(selectAppearanceFrame(smooth, 'walk', 'right', 200, true)).toMatchObject({
      layer: 'base',
    })
    expect(selectAppearanceFrame(smooth, 'walk', 'right', 800, true)).toMatchObject({
      layer: 'base',
    })
    right.extra[0].splitAtMs = 200
    expect(validateAppearanceManifest(smooth)).toContain(
      'appearance.clips.walk.right.extra.0: splitAtMs must be before the next base frame',
    )
  })

  test('rejects out-of-bounds crops, incorrect source sizes, and declared quota excess', () => {
    const invalid = structuredClone(manifest)
    const down = invalid.clips.idle.down
    if (!down || !('base' in down)) throw new Error('missing test clip')
    down.base[0].cropRect.x = 1
    down.base[0].sourceSize.w = 65
    expect(validateAppearanceManifest(invalid)).toEqual(
      expect.arrayContaining([
        'appearance.clips.idle.down.base.0: sourceSize differs from canvasSize',
        'appearance.clips.idle.down.base.0: crop is outside the canvas or payload',
      ]),
    )
    const oversized = structuredClone(manifest)
    oversized.payloads[0].byteLength = 256 * 1024 + 1
    expect(
      validateAppearanceManifest(oversized).some((problem) => problem.includes('byteLength')),
    ).toBe(true)
  })

  test('requires owner identity only for personal packages', () => {
    const personal = { ...manifest, source: 'personal' }
    expect(validateAppearanceManifest(personal)).toContain(
      'appearance.ownerUid: required only for personal packages',
    )
    const personalPayloads = structuredClone(manifest.payloads)
    personalPayloads.forEach((payload) => {
      delete payload.assetKey
    })
    expect(
      validateAppearanceManifest({
        ...personal,
        ownerUid: 'alice',
        payloads: personalPayloads,
      }),
    ).toEqual([])
  })
})

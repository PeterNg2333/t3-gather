import { describe, expect, test } from 'vitest'
import {
  FARM_ASSET_MANIFEST,
  FARM_ASSET_URLS,
  cropAssetKey,
  matureCropUrl,
  type FarmAssetKey,
} from '@/plugins/games/qq-farm/assets.manifest.ts'
import { OVERHAUL_ASSET_URLS } from '@/plugins/games/qq-farm/assets-overhaul.catalog.ts'
import { CROP_IDS, LEGACY_CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { DECORATION_IDS } from '@/plugins/games/qq-farm/model/decorations.catalog.ts'
import {
  ANIMAL_CATALOG,
  ANIMAL_IDS,
  BYPRODUCT_IDS,
} from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { FISH_IDS, POND_CATALOG } from '@/plugins/games/qq-farm/model/pond.catalog.ts'
import {
  PRODUCT_IDS,
  RECIPE_IDS,
  WORKSHOP_RECIPES,
} from '@/plugins/games/qq-farm/model/workshop.catalog.ts'

const images = import.meta.glob<string>('../../../../src/plugins/games/qq-farm/assets/*.webp', {
  query: '?inline',
  import: 'default',
  eager: true,
})
const provenance = import.meta.glob<unknown>(
  '../../../../src/plugins/games/qq-farm/assets/*.webp.generation.json',
  { import: 'default', eager: true },
)
const vectorFiles = import.meta.glob('../../../../src/plugins/games/qq-farm/assets/*.svg')
const assetPath = (key: string): string =>
  `../../../../src/plugins/games/qq-farm/assets/${key}.webp`
const object = (value: unknown): Record<string, unknown> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Expected a provenance object')
  }
  return value as Record<string, unknown>
}
const bytesFor = (key: string): Uint8Array<ArrayBuffer> => {
  const encoded = images[assetPath(key)]
  expect(encoded, `Missing binary WebP: ${key}`).toMatch(/^data:image\/webp;base64,/)
  return Uint8Array.from(atob(encoded.slice(encoded.indexOf(',') + 1)), (value) =>
    value.charCodeAt(0),
  )
}
const sha256 = async (bytes: Uint8Array<ArrayBuffer>): Promise<string> =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')
const webp = (key: string): { width: number; height: number; alpha: boolean } => {
  const bytes = bytesFor(key)
  const view = new DataView(bytes.buffer)
  const textAt = (offset: number, length: number): string =>
    String.fromCharCode(...bytes.slice(offset, offset + length))
  const uint24 = (offset: number): number =>
    bytes[offset] + bytes[offset + 1] * 256 + bytes[offset + 2] * 65536
  expect(bytes.length, key).toBeGreaterThan(100)
  expect(textAt(0, 4), key).toBe('RIFF')
  expect(textAt(8, 4), key).toBe('WEBP')
  expect(view.getUint32(4, true) + 8, key).toBe(bytes.length)
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const tag = textAt(offset, 4)
    const length = view.getUint32(offset + 4, true)
    const payload = offset + 8
    expect(payload + length, key).toBeLessThanOrEqual(bytes.length)
    if (tag === 'VP8X') {
      return {
        width: uint24(payload + 4) + 1,
        height: uint24(payload + 7) + 1,
        alpha: (bytes[payload] & 0x10) !== 0,
      }
    }
    if (tag === 'VP8L') {
      expect(bytes[payload]).toBe(0x2f)
      const bits = view.getUint32(payload + 1, true)
      return {
        width: (bits & 0x3fff) + 1,
        height: ((bits >>> 14) & 0x3fff) + 1,
        alpha: (bits & 0x10000000) !== 0,
      }
    }
    if (tag === 'VP8 ') {
      expect(textAt(payload + 3, 3)).toBe('\x9d\x01\x2a')
      return {
        width: view.getUint16(payload + 6, true) & 0x3fff,
        height: view.getUint16(payload + 8, true) & 0x3fff,
        alpha: false,
      }
    }
    offset = payload + length + (length % 2)
  }
  throw new Error(`No WebP image chunk: ${key}`)
}
const registered = (key: string): string => {
  expect(key in FARM_ASSET_URLS, key).toBe(true)
  const url = FARM_ASSET_URLS[key as FarmAssetKey]
  expect(url, key).toMatch(new RegExp(`/${key}\\.webp(?:\\?.*)?$`))
  expect(FARM_ASSET_MANIFEST.assets[key]).toEqual({ kind: 'image', url })
  return url
}
const tools = [
  'tool-harvest-all',
  'tool-swatter',
  'tool-broom',
  'icon-fodder',
  'icon-poop',
  'icon-mosquito',
  'icon-orders',
  'tool-plow-all',
  'tool-care-all',
  'icon-daily',
  'icon-book',
] as const
const rareCrops = ['crystal-berry', 'starfruit', 'golden-lotus'] as const
const animalKeys = [...ANIMAL_IDS.map((id) => ANIMAL_CATALOG[id].assetKey), 'actor-cat']
const stages = ['seedling', 'growing', 'mature'] as const
const newCropIds = CROP_IDS.filter((id) => !LEGACY_CROP_IDS.some((legacy) => legacy === id))
const expectedNewKeys = [
  ...animalKeys.filter((key) => key !== 'actor-cow' && key !== 'actor-cat'),
  ...newCropIds.flatMap((id) => stages.map((stage) => `${id}-${stage}`)),
  ...FISH_IDS.map((id) => `fish-${id}`),
  ...BYPRODUCT_IDS.map((id) => `byproduct-${id}`),
  ...PRODUCT_IDS.map((id) => `product-${id}`),
  ...rareCrops.map((id) => `seed-${id}`),
  ...DECORATION_IDS.map((id) => `decoration-${id}`),
  ...tools,
  'dog-husky-awake',
  'dog-husky-sleeping',
  'workshop-machine',
  'workshop-scene-v2',
]

describe('QQ Farm CP-3 asset completeness', () => {
  test('covers the full authoritative asset inventory without vectors or placeholders', async () => {
    expect(ANIMAL_IDS).toHaveLength(18)
    expect(CROP_IDS).toHaveLength(24)
    expect(newCropIds).toHaveLength(9)
    expect(FISH_IDS).toHaveLength(10)
    expect(BYPRODUCT_IDS).toHaveLength(16)
    expect(RECIPE_IDS).toHaveLength(21)
    expect(DECORATION_IDS).toHaveLength(6)
    expect(expectedNewKeys).toHaveLength(108)
    expect(Object.keys(OVERHAUL_ASSET_URLS).sort()).toEqual([...expectedNewKeys].sort())
    expect(Object.keys(vectorFiles)).toEqual([])
    const hashes = await Promise.all(expectedNewKeys.map((key) => sha256(bytesFor(key))))
    expect(new Set(hashes).size).toBe(108)
    expect(new Set(Object.values(OVERHAUL_ASSET_URLS)).size).toBe(108)
  })

  test.each(animalKeys)(
    '%s has its own transparent full-resolution WebP and provenance',
    async (key) => {
      registered(key)
      expect(webp(key)).toEqual({ width: 384, height: 384, alpha: true })
      const manifest = object(provenance[assetPath(key) + '.generation.json'])
      const output = object(manifest.output)
      expect(output.file).toBe(key + '.webp')
      expect(output.bytes).toBe(bytesFor(key).length)
      expect(output.sha256).toBe(await sha256(bytesFor(key)))
      expect(output.dimensions).toEqual([384, 384])
    },
  )

  test('all nineteen animal images have distinct URLs and binary content', async () => {
    expect(new Set(animalKeys.map(registered)).size).toBe(19)
    const hashes = await Promise.all(animalKeys.map((key) => sha256(bytesFor(key))))
    expect(new Set(hashes).size).toBe(19)
  })

  test.each(CROP_IDS)('%s has all three real growth-stage sprites', (id) => {
    for (const [index, stage] of stages.entries()) {
      const key = `${id}-${stage}`
      registered(key)
      const image = webp(key)
      if (newCropIds.includes(id)) {
        expect(image).toEqual({ width: 384, height: 384, alpha: true })
      } else {
        expect(image.alpha).toBe(true)
        expect(image.width).toBeGreaterThanOrEqual(128)
        expect(image.height).toBeGreaterThanOrEqual(128)
      }
      expect(cropAssetKey(id, (['sprout', 'growing', 'mature'] as const)[index])).toBe(key)
    }
    expect(matureCropUrl(id)).toBe(registered(`${id}-mature`))
  })

  test.each(FISH_IDS)('%s has a distinct catalog-linked fish icon', (id) => {
    expect(POND_CATALOG[id].assetKey).toBe(`fish-${id}`)
    registered(POND_CATALOG[id].assetKey)
    expect(webp(`fish-${id}`)).toEqual({ width: 256, height: 256, alpha: true })
  })

  test.each(RECIPE_IDS)('%s has an icon for its actual recipe output', (id) => {
    const output = WORKSHOP_RECIPES[id].output
    const itemKeys = {
      fertilizerNormal: 'icon-fertilizer',
      fertilizerFast: 'icon-fertilizer-fast',
      fertilizerInstant: 'icon-fertilizer-instant',
      dogFood: 'icon-dog-food',
    }
    const key =
      output.kind === 'item'
        ? itemKeys[output.id]
        : output.kind === 'seed'
          ? `seed-${output.id}`
          : `product-${output.id}`
    registered(key)
    expect(webp(key).alpha).toBe(true)
  })

  test.each(expectedNewKeys)(
    '%s preserves actual generator provenance and inspected output',
    async (key) => {
      registered(key)
      const manifest = object(provenance[assetPath(key) + '.generation.json'])
      const output = object(manifest.output)
      const review = object(manifest.visualReview)
      const source = object(manifest.sourceImage)
      const alpha = object(output.alpha)
      if (manifest.tool === 'agy generate_image') {
        expect(manifest.model).toBeUndefined()
        expect(key).toMatch(/^(fish|product)-/)
      } else if (manifest.tool === 'image_gen.imagegen (built-in)') {
        expect(manifest.transparentBackground).toBe(true)
        expect(manifest.model).toBeUndefined()
      } else {
        expect(manifest.model).toBe('gemini-3.1-flash-image')
        expect(manifest.returnedModel).toBe('gemini-3.1-flash-image')
      }
      expect(manifest.prompt).toBeTypeOf('string')
      expect(manifest.referenceImages).toBeInstanceOf(Array)
      expect(source.sha256).toMatch(/^[a-f0-9]{64}$/)
      expect(output.file).toBe(key + '.webp')
      expect(output.bytes).toBe(bytesFor(key).length)
      expect(output.sha256).toBe(await sha256(bytesFor(key)))
      expect(review.accepted).toBe(true)
      expect(review.backgrounds).toEqual(['#fff8e1', '#1f2937'])
      expect(object(review.contactSheet).sha256).toMatch(/^[a-f0-9]{64}$/)
      expect(review.notes).toBeTypeOf('string')
      const image = webp(key)
      expect(output.dimensions).toEqual([image.width, image.height])
      if (key === 'workshop-scene-v2') {
        expect(image).toEqual({ width: 1280, height: 720, alpha: false })
        expect(alpha.min).toBe(255)
      } else {
        const size =
          key.startsWith('actor-') ||
          key.startsWith('dog-') ||
          key === 'workshop-machine' ||
          newCropIds.some((id) => stages.some((stage) => key === `${id}-${stage}`))
            ? 384
            : 256
        expect(image).toEqual({ width: size, height: size, alpha: true })
        expect(alpha.min).toBe(0)
        expect(alpha.max).toBe(255)
        expect(alpha.transparentPixels).toBeGreaterThan(size * size * 0.1)
        expect(alpha.opaquePixels).toBeGreaterThan(0)
      }
    },
  )

  test('dachshund awake and sleeping WebP sprites are registered 384x384 transparent assets', () => {
    for (const key of ['dog-dachshund-awake', 'dog-dachshund-sleeping'] as const) {
      registered(key)
      expect(webp(key)).toEqual({ width: 384, height: 384, alpha: true })
    }
  })

  test('farm bank building icon is a registered 256x256 transparent WebP asset', () => {
    registered('tool-bank')
    expect(webp('tool-bank')).toEqual({ width: 256, height: 256, alpha: true })
  })
})

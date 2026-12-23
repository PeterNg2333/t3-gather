import { describe, expect, test } from 'vitest'
import {
  FARM_ASSET_MANIFEST,
  FARM_ASSET_URLS,
  cropAssetKey,
  matureCropUrl,
  type FarmAssetKey,
} from '@/plugins/games/qq-farm/assets.manifest.ts'
import { LV100_ASSET_URLS } from '@/plugins/games/qq-farm/assets-lv100.catalog.ts'
import { OVERHAUL_ASSET_URLS } from '@/plugins/games/qq-farm/assets-overhaul.catalog.ts'
import { ANIMAL_ACTION_SHEETS } from '@/plugins/games/qq-farm/scene/animal-actions.catalog.ts'
import { ANIMAL_WALK_SHEETS } from '@/plugins/games/qq-farm/scene/animal-sprites.catalog.ts'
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
const cp3AnimalIds = ANIMAL_IDS.slice(0, 18)
const cp3AnimalKeys = [...cp3AnimalIds.map((id) => ANIMAL_CATALOG[id].assetKey), 'actor-cat']
const cp3CropIds = CROP_IDS.slice(15, 24)
const cp3FishIds = FISH_IDS.slice(0, 10)
const cp3ByproductIds = BYPRODUCT_IDS.slice(0, 16)
const cp3ProductIds = PRODUCT_IDS.slice(0, 14)
const cp3DecorationIds = DECORATION_IDS.slice(0, 6)
const lv100AnimalIds = ANIMAL_IDS.slice(18)
const lv100CropIds = CROP_IDS.slice(24)
const lv100RareCrops = ['snow-lotus', 'treasure-bowl'] as const
const lv100Dogs = ['shepherd', 'bulldog', 'mastiff', 'panda-guard'] as const
const lv100Keys = [
  'soil-amethyst',
  'soil-sapphire',
  ...lv100CropIds.flatMap((id) =>
    (['seedling', 'growing', 'mature'] as const).map((s) => `${id}-${s}`),
  ),
  ...lv100RareCrops.map((id) => `seed-${id}`),
  ...DECORATION_IDS.slice(6).map((id) => `decoration-${id}`),
  ...FISH_IDS.slice(10).map((id) => `fish-${id}`),
  ...BYPRODUCT_IDS.slice(16).map((id) => `byproduct-${id}`),
  ...PRODUCT_IDS.slice(14).map((id) => `product-${id}`),
  ...lv100Dogs.flatMap((id) => [`dog-${id}-awake`, `dog-${id}-sleeping`]),
  ...lv100AnimalIds.map((id) => `actor-${id}`),
]
const lv100StripKeys = lv100AnimalIds.flatMap((id) => [`actor-${id}-walk`, `actor-${id}-actions`])
const stages = ['seedling', 'growing', 'mature'] as const
const newCropIds = CROP_IDS.filter((id) => !LEGACY_CROP_IDS.some((legacy) => legacy === id))
const expectedNewKeys = [
  ...cp3AnimalKeys.filter((key) => key !== 'actor-cow' && key !== 'actor-cat'),
  ...cp3CropIds.flatMap((id) => stages.map((stage) => `${id}-${stage}`)),
  ...cp3FishIds.map((id) => `fish-${id}`),
  ...cp3ByproductIds.map((id) => `byproduct-${id}`),
  ...cp3ProductIds.map((id) => `product-${id}`),
  ...rareCrops.map((id) => `seed-${id}`),
  ...cp3DecorationIds.map((id) => `decoration-${id}`),
  ...tools,
  'dog-husky-awake',
  'dog-husky-sleeping',
  'workshop-machine',
  'workshop-scene-v2',
]

describe('QQ Farm CP-3 asset completeness', () => {
  test('covers the full authoritative asset inventory without vectors or placeholders', async () => {
    expect(ANIMAL_IDS).toHaveLength(24)
    expect(CROP_IDS).toHaveLength(36)
    expect(newCropIds).toHaveLength(21)
    expect(FISH_IDS).toHaveLength(16)
    expect(BYPRODUCT_IDS).toHaveLength(22)
    expect(RECIPE_IDS).toHaveLength(33)
    expect(DECORATION_IDS).toHaveLength(10)
    expect(expectedNewKeys).toHaveLength(108)
    expect(Object.keys(OVERHAUL_ASSET_URLS).sort()).toEqual([...expectedNewKeys].sort())
    expect(Object.keys(vectorFiles)).toEqual([])
    const hashes = await Promise.all(expectedNewKeys.map((key) => sha256(bytesFor(key))))
    expect(new Set(hashes).size).toBe(108)
    expect(new Set(Object.values(OVERHAUL_ASSET_URLS)).size).toBe(108)
  })

  test.each(cp3AnimalKeys)(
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

  test('all twenty-five animal images have distinct URLs and binary content', async () => {
    expect(new Set(animalKeys.map(registered)).size).toBe(25)
    const hashes = await Promise.all(animalKeys.map((key) => sha256(bytesFor(key))))
    expect(new Set(hashes).size).toBe(25)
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

const expectedLv100Size = (key: string): { width: number; height: number } => {
  if (key.startsWith('soil-')) return { width: 320, height: 246 }
  if (
    key.startsWith('actor-') ||
    key.startsWith('dog-') ||
    lv100CropIds.some((id) => stages.some((stage) => key === `${id}-${stage}`))
  ) {
    return { width: 384, height: 384 }
  }
  return { width: 256, height: 256 }
}

describe('QQ Farm Lv.100 Phase 1 asset completeness', () => {
  test('registers 80 unique manifest WebPs and 12 animation strips disjoint from CP-3', async () => {
    expect(lv100Keys).toHaveLength(80)
    expect(lv100StripKeys).toHaveLength(12)
    expect(Object.keys(LV100_ASSET_URLS).sort()).toEqual([...lv100Keys].sort())
    expect(Object.keys(vectorFiles)).toEqual([])
    for (const key of lv100Keys) {
      registered(key)
      expect(webp(key)).toEqual({ ...expectedLv100Size(key), alpha: true })
    }
    for (const id of lv100AnimalIds) {
      expect(ANIMAL_WALK_SHEETS[id]).toMatch(new RegExp(`/actor-${id}-walk\\.webp(?:\\?.*)?$`))
      expect(webp(`actor-${id}-walk`)).toEqual({ width: 2048, height: 256, alpha: true })
      expect(ANIMAL_ACTION_SHEETS[id]).toMatch(new RegExp(`/actor-${id}-actions\\.webp(?:\\?.*)?$`))
      expect(webp(`actor-${id}-actions`)).toEqual({ width: 1024, height: 256, alpha: true })
    }
    const cp3Hashes = new Set(
      await Promise.all(expectedNewKeys.map((key) => sha256(bytesFor(key)))),
    )
    const lv100Hashes = await Promise.all(
      [...lv100Keys, ...lv100StripKeys].map((key) => sha256(bytesFor(key))),
    )
    expect(new Set(lv100Hashes).size).toBe(92)
    for (const hash of lv100Hashes) expect(cp3Hashes.has(hash)).toBe(false)
  })
})

import * as z from 'zod/mini'
import { ASSET_FILTER_VALUES, ASSET_KEY_PATTERN } from '@/shared/constants.ts'
import { formatSchemaProblems, isHexColor } from '@/shared/helpers/index.ts'
import type { HexColor } from '@/shared/types.ts'

const AssetKeySchema = z.string().check(z.regex(ASSET_KEY_PATTERN))
const AssetUrlSchema = z.string().check(z.minLength(1))
const PositiveNumberSchema = z.number().check(z.positive())
const FrameIndexSchema = z.int().check(z.gte(0))
const AssetFilterSchema = z.optional(z.enum(ASSET_FILTER_VALUES))
const ColorSchema = z.custom<HexColor>(isHexColor)

const AssetSourceSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('svg'),
    url: AssetUrlSchema,
    width: PositiveNumberSchema,
    height: PositiveNumberSchema,
    filter: AssetFilterSchema,
  }),
  z.strictObject({
    kind: z.literal('image'),
    url: AssetUrlSchema,
    filter: AssetFilterSchema,
  }),
  z.strictObject({
    kind: z.literal('spritesheet'),
    url: AssetUrlSchema,
    frameWidth: PositiveNumberSchema,
    frameHeight: PositiveNumberSchema,
    frameCount: z.optional(z.int().check(z.positive())),
    filter: AssetFilterSchema,
  }),
  z.strictObject({
    kind: z.literal('atlas'),
    url: AssetUrlSchema,
    dataUrl: AssetUrlSchema,
    filter: AssetFilterSchema,
  }),
])

const FrameRefSchema = z.strictObject({
  asset: AssetKeySchema,
  frame: z.optional(z.union([FrameIndexSchema, z.string().check(z.minLength(1))])),
})

const AnimationSpecSchema = z.strictObject({
  frames: z.union([
    z.array(FrameRefSchema).check(z.minLength(1)),
    z.strictObject({
      asset: AssetKeySchema,
      start: FrameIndexSchema,
      end: FrameIndexSchema,
    }),
  ]),
  frameRate: PositiveNumberSchema,
  repeat: z.optional(z.int().check(z.gte(-1))),
  yoyo: z.optional(z.boolean()),
})

const AssetManifestSchema = z.strictObject({
  assets: z.record(AssetKeySchema, AssetSourceSchema),
  animations: z.optional(z.record(AssetKeySchema, AnimationSpecSchema)),
})

const AssetRefSchema = z.union([FrameRefSchema, z.strictObject({ animation: AssetKeySchema })])

type AssetFilter = (typeof ASSET_FILTER_VALUES)[number]
type AssetSource = z.infer<typeof AssetSourceSchema>
type FrameRef = z.infer<typeof FrameRefSchema>
type AnimationSpec = z.infer<typeof AnimationSpecSchema>
type AssetManifest = z.infer<typeof AssetManifestSchema>
type AssetRef = z.infer<typeof AssetRefSchema>

const validateFrameReference = (manifest: AssetManifest, reference: FrameRef): string | null => {
  const asset = manifest.assets[reference.asset]
  if (!asset) {
    return `refers to missing asset "${reference.asset}"`
  }

  if (typeof reference.frame === 'string') {
    if (asset.kind !== 'atlas') {
      return `frame "${reference.frame}" needs an atlas, but "${reference.asset}" is ${asset.kind}`
    }
    return null
  }

  if (typeof reference.frame !== 'number') {
    return null
  }

  if (asset.kind !== 'spritesheet') {
    return `frame ${reference.frame} needs a spritesheet, but "${reference.asset}" is ${asset.kind}`
  }

  if (asset.frameCount !== undefined && reference.frame >= asset.frameCount) {
    return `frame ${reference.frame} is outside "${reference.asset}" (${asset.frameCount} frames)`
  }

  return null
}

const validateAssetReference = (manifest: AssetManifest, reference: AssetRef): string | null => {
  if ('animation' in reference) {
    const hasAnimation = manifest.animations?.[reference.animation] !== undefined
    if (hasAnimation) {
      return null
    }
    return `refers to missing animation "${reference.animation}"`
  }

  return validateFrameReference(manifest, reference)
}

const validateManifest = (input: unknown): string[] => {
  const schemaProblems = formatSchemaProblems(AssetManifestSchema, input, 'manifest')
  if (schemaProblems.length > 0) {
    return schemaProblems
  }

  const manifest = input as AssetManifest
  const problems: string[] = []
  const animations = manifest.animations ?? {}

  for (const [animationKey, animationSpec] of Object.entries(animations)) {
    const framesPath = `manifest.animations.${animationKey}.frames`
    const frames = animationSpec.frames

    if (Array.isArray(frames)) {
      frames.forEach((frameRef, index) => {
        const problem = validateFrameReference(manifest, frameRef)
        if (problem !== null) {
          problems.push(`${framesPath}.${index}: ${problem}`)
        }
      })
      continue
    }

    if (frames.start > frames.end) {
      problems.push(`${framesPath}: start ${frames.start} is after end ${frames.end}`)
    }

    const endFrameProblem = validateFrameReference(manifest, {
      asset: frames.asset,
      frame: frames.end,
    })
    if (endFrameProblem !== null) {
      problems.push(`${framesPath}: ${endFrameProblem}`)
    }
  }

  return problems
}

export {
  AnimationSpecSchema,
  AssetManifestSchema,
  AssetRefSchema,
  AssetSourceSchema,
  ColorSchema,
  FrameRefSchema,
  validateAssetReference,
  validateFrameReference,
  validateManifest,
}
export type { AnimationSpec, AssetFilter, AssetManifest, AssetRef, AssetSource, FrameRef }

import * as z from 'zod/mini'
import { formatSchemaProblems } from '@/shared/helpers/zod.helper.ts'

const APPEARANCE_ACTIONS = ['idle', 'walk', 'run', 'sit', 'typing'] as const
const PACKAGE_ACTIONS = [...APPEARANCE_ACTIONS, 'interact', 'farm', 'celebrate'] as const
const APPEARANCE_FACINGS = ['up', 'down', 'left', 'right'] as const
const APPEARANCE_LIMITS = {
  payloadBytes: 256 * 1024,
  packageBytes: 4 * 1024 * 1024,
  manifestBytes: 64 * 1024,
  payloads: 48,
  atlasSide: 2048,
  atlasRgbaBytes: 8 * 1024 * 1024,
  baseRgbaBytes: 16 * 1024 * 1024,
  packageRgbaBytes: 32 * 1024 * 1024,
} as const

const IdentifierSchema = z.string().check(z.regex(/^[A-Za-z0-9-]{1,64}$/))
const OwnerIdSchema = z.string().check(z.minLength(1), z.maxLength(128))
const FacingSchema = z.enum(APPEARANCE_FACINGS)
const PositivePixelSchema = z.int().check(z.gte(1), z.lte(APPEARANCE_LIMITS.atlasSide))
const PixelSchema = z.int().check(z.gte(0))
const AnchorSchema = z.number().check(z.refine(Number.isFinite), z.gte(0))
const SizeSchema = z.strictObject({ w: PositivePixelSchema, h: PositivePixelSchema })
const PointSchema = z.strictObject({ x: PixelSchema, y: PixelSchema })
const CropSchema = z.strictObject({
  x: PixelSchema,
  y: PixelSchema,
  w: PositivePixelSchema,
  h: PositivePixelSchema,
})

const AppearanceRefSchema = z.discriminatedUnion('source', [
  z.strictObject({ source: z.literal('default') }),
  z.strictObject({
    source: z.literal('official'),
    packageId: IdentifierSchema,
    versionId: IdentifierSchema,
  }),
  z.strictObject({
    source: z.literal('personal'),
    ownerUid: OwnerIdSchema,
    packageId: IdentifierSchema,
    versionId: IdentifierSchema,
  }),
])

const PayloadRefSchema = z.strictObject({
  id: IdentifierSchema,
  layer: z.enum(['base', 'extra', 'thumbnail']),
  assetKey: z.optional(z.string().check(z.regex(/^[a-z0-9][a-z0-9.-]{0,63}$/))),
  mime: z.enum(['image/png', 'image/webp']),
  byteLength: z.int().check(z.gte(1), z.lte(APPEARANCE_LIMITS.payloadBytes)),
  width: PositivePixelSchema,
  height: PositivePixelSchema,
  sha256: z.string().check(z.regex(/^[a-f0-9]{64}$/)),
})

const frameFields = {
  payloadId: IdentifierSchema,
  cropRect: CropSchema,
  sourceSize: SizeSchema,
  sourceOffset: PointSchema,
  footAnchor: z.strictObject({ x: AnchorSchema, y: AnchorSchema }),
}
const BaseFrameSchema = z.strictObject({
  ...frameFields,
  durationMs: z.int().check(z.gte(1), z.lte(10_000)),
})
const ExtraFrameSchema = z.strictObject({
  ...frameFields,
  splitAtMs: z.int().check(z.gte(1)),
})
const DirectClipSchema = z.strictObject({
  loop: z.boolean(),
  base: z.array(BaseFrameSchema).check(z.minLength(1), z.maxLength(4)),
  extra: z.optional(z.array(ExtraFrameSchema).check(z.length(4))),
})
const AppearanceClipSchema = z.union([DirectClipSchema, z.strictObject({ mirrorOf: FacingSchema })])
const AppearanceManifestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  source: z.enum(['official', 'personal']),
  packageId: IdentifierSchema,
  versionId: IdentifierSchema,
  ownerUid: z.optional(OwnerIdSchema),
  name: z.optional(z.string().check(z.minLength(1), z.maxLength(80))),
  galleryVisible: z.optional(z.boolean()),
  style: z.enum(['pixel', 'smooth']),
  renderer: z.literal('sprite'),
  canvasSize: SizeSchema,
  displayHeightTiles: z.number().check(z.refine(Number.isFinite), z.gte(0.5), z.lte(2)),
  thumbnailId: IdentifierSchema,
  eventAliases: z.optional(
    z.record(z.string().check(z.regex(/^[a-z][a-z0-9-]{0,31}$/)), z.enum(PACKAGE_ACTIONS)),
  ),
  payloads: z
    .array(PayloadRefSchema)
    .check(z.minLength(1), z.maxLength(APPEARANCE_LIMITS.payloads)),
  clips: z.record(z.string(), z.record(z.string(), AppearanceClipSchema)),
})

type AppearanceRef = z.infer<typeof AppearanceRefSchema>
type AppearanceManifest = z.infer<typeof AppearanceManifestSchema>
type DirectClip = z.infer<typeof DirectClipSchema>

const isDirectClip = (clip: z.infer<typeof AppearanceClipSchema>): clip is DirectClip =>
  'base' in clip

type AppearanceFrame = DirectClip['base'][number] | NonNullable<DirectClip['extra']>[number]
type AppearancePayload = AppearanceManifest['payloads'][number]

const validateFrame = (
  manifest: AppearanceManifest,
  clip: DirectClip,
  layer: 'base' | 'extra',
  frame: AppearanceFrame,
  index: number,
  path: string,
  payloads: ReadonlyMap<string, AppearancePayload>,
  problems: string[],
): void => {
  const framePath = `${path}.${layer}.${index}`
  const payload = payloads.get(frame.payloadId)
  if (payload?.layer !== layer) problems.push(`${framePath}: wrong or missing payload`)
  if (frame.sourceSize.w !== manifest.canvasSize.w || frame.sourceSize.h !== manifest.canvasSize.h)
    problems.push(`${framePath}: sourceSize differs from canvasSize`)
  if (frame.footAnchor.x > frame.sourceSize.w || frame.footAnchor.y > frame.sourceSize.h)
    problems.push(`${framePath}: footAnchor is outside the canvas`)
  const outsideCanvas =
    frame.sourceOffset.x + frame.cropRect.w > frame.sourceSize.w ||
    frame.sourceOffset.y + frame.cropRect.h > frame.sourceSize.h
  const outsidePayload =
    payload !== undefined &&
    (frame.cropRect.x + frame.cropRect.w > payload.width ||
      frame.cropRect.y + frame.cropRect.h > payload.height)
  if (outsideCanvas || outsidePayload)
    problems.push(`${framePath}: crop is outside the canvas or payload`)
  if (layer === 'extra' && 'splitAtMs' in frame) {
    const duration = clip.base[index]?.durationMs ?? 0
    if (frame.splitAtMs >= duration)
      problems.push(`${framePath}: splitAtMs must be before the next base frame`)
  }
}

const validateClip = (
  manifest: AppearanceManifest,
  directions: AppearanceManifest['clips'][string],
  facing: string,
  clip: z.infer<typeof AppearanceClipSchema>,
  actionId: string,
  payloads: ReadonlyMap<string, AppearancePayload>,
  problems: string[],
): void => {
  const path = `appearance.clips.${actionId}.${facing}`
  if (!(APPEARANCE_FACINGS as readonly string[]).includes(facing)) {
    problems.push(`${path}: unknown facing`)
    return
  }
  if (!isDirectClip(clip)) {
    const oppositeSide =
      (facing === 'left' && clip.mirrorOf === 'right') ||
      (facing === 'right' && clip.mirrorOf === 'left')
    if (!oppositeSide) problems.push(`${path}: mirror must point to the opposite side`)
    else if (!directions[clip.mirrorOf] || !isDirectClip(directions[clip.mirrorOf]))
      problems.push(`${path}: mirror target must contain direct frames`)
    return
  }
  if (clip.extra && (!clip.loop || clip.base.length !== 4))
    problems.push(`${path}: extra frames need a four-frame loop`)
  for (const [layer, frames] of [
    ['base', clip.base],
    ['extra', clip.extra ?? []],
  ] as const)
    frames.forEach((frame, index) =>
      validateFrame(manifest, clip, layer, frame, index, path, payloads, problems),
    )
}

const validateClips = (
  manifest: AppearanceManifest,
  payloads: ReadonlyMap<string, AppearancePayload>,
  problems: string[],
): void => {
  for (const [actionId, directions] of Object.entries(manifest.clips)) {
    if (!(PACKAGE_ACTIONS as readonly string[]).includes(actionId)) {
      problems.push(`appearance.clips.${actionId}: unknown action`)
      continue
    }
    for (const [facing, clip] of Object.entries(directions))
      validateClip(manifest, directions, facing, clip, actionId, payloads, problems)
  }
  for (const actionId of ['idle', 'walk'] as const) {
    for (const facing of APPEARANCE_FACINGS)
      if (!manifest.clips[actionId]?.[facing])
        problems.push(`appearance.clips.${actionId}.${facing}: required clip is missing`)
  }
}

const validateAppearanceManifest = (input: unknown): string[] => {
  const parsed = AppearanceManifestSchema.safeParse(input)
  if (!parsed.success) return formatSchemaProblems(AppearanceManifestSchema, input, 'appearance')
  const manifest = parsed.data
  const problems: string[] = []
  if (new TextEncoder().encode(JSON.stringify(input)).byteLength > APPEARANCE_LIMITS.manifestBytes)
    problems.push('appearance: manifest exceeds 64 KiB')
  if (manifest.source === 'personal' ? !manifest.ownerUid : manifest.ownerUid !== undefined)
    problems.push('appearance.ownerUid: required only for personal packages')

  const payloads = new Map(manifest.payloads.map((payload) => [payload.id, payload]))
  if (payloads.size !== manifest.payloads.length)
    problems.push('appearance.payloads: duplicate payload ID')
  const encodedBytes = manifest.payloads.reduce((sum, payload) => sum + payload.byteLength, 0)
  if (encodedBytes > APPEARANCE_LIMITS.packageBytes)
    problems.push('appearance.payloads: package exceeds 4 MiB')
  const thumbnail = payloads.get(manifest.thumbnailId)
  if (thumbnail?.layer !== 'thumbnail')
    problems.push('appearance.thumbnailId: must reference a thumbnail payload')

  let baseRgbaBytes = 0
  let otherRgbaBytes = 0
  for (const payload of manifest.payloads) {
    if (manifest.source === 'official' ? !payload.assetKey : payload.assetKey !== undefined)
      problems.push(
        `appearance.payloads.${payload.id}: assetKey is required only for official packages`,
      )
    const rgbaBytes = payload.width * payload.height * 4
    if (rgbaBytes > APPEARANCE_LIMITS.atlasRgbaBytes)
      problems.push(`appearance.payloads.${payload.id}: decoded atlas exceeds 8 MiB`)
    if (payload.layer === 'base') baseRgbaBytes += rgbaBytes
    if (payload.layer !== 'base') otherRgbaBytes += rgbaBytes
  }
  if (baseRgbaBytes > APPEARANCE_LIMITS.baseRgbaBytes)
    problems.push('appearance.payloads: base layers exceed 16 MiB decoded')
  if (baseRgbaBytes + otherRgbaBytes > APPEARANCE_LIMITS.packageRgbaBytes)
    problems.push('appearance.payloads: package exceeds 32 MiB decoded')

  validateClips(manifest, payloads, problems)
  return problems
}

export {
  APPEARANCE_ACTIONS,
  APPEARANCE_FACINGS,
  APPEARANCE_LIMITS,
  AppearanceManifestSchema,
  AppearanceRefSchema,
  validateAppearanceManifest,
}
export type { AppearanceManifest, AppearanceRef }

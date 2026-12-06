import * as z from 'zod/mini'
import { isHexColor } from './helpers.ts'
import type { HexColor } from './types.ts'

const Key = z.string().check(z.regex(/^[a-z0-9][a-z0-9.-]{0,63}$/))
const Url = z.string().check(z.minLength(1))
const Size = z.number().check(z.positive())
const FrameIndex = z.int().check(z.gte(0))
const Filter = z.optional(z.enum(['smooth', 'pixel']))
const Color = z.custom<HexColor>(isHexColor)

const AssetSourceSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('svg'), url: Url, width: Size, height: Size, filter: Filter }),
  z.strictObject({ kind: z.literal('image'), url: Url, filter: Filter }),
  z.strictObject({
    kind: z.literal('spritesheet'),
    url: Url,
    frameWidth: Size,
    frameHeight: Size,
    frameCount: z.optional(z.int().check(z.positive())),
    filter: Filter,
  }),
  z.strictObject({ kind: z.literal('atlas'), url: Url, dataUrl: Url, filter: Filter }),
])

const FrameRefSchema = z.strictObject({
  asset: Key,
  frame: z.optional(z.union([FrameIndex, z.string().check(z.minLength(1))])),
})

const AnimationSpecSchema = z.strictObject({
  frames: z.union([
    z.array(FrameRefSchema).check(z.minLength(1)),
    z.strictObject({ asset: Key, start: FrameIndex, end: FrameIndex }),
  ]),
  frameRate: Size,
  repeat: z.optional(z.int().check(z.gte(-1))),
  yoyo: z.optional(z.boolean()),
})

const AssetManifestSchema = z.strictObject({
  assets: z.record(Key, AssetSourceSchema),
  animations: z.optional(z.record(Key, AnimationSpecSchema)),
})

const AssetRefSchema = z.union([FrameRefSchema, z.strictObject({ animation: Key })])
const TileRefSchema = z.union([AssetRefSchema, z.array(AssetRefSchema).check(z.minLength(1))])
const TileSizeSchema = z.int().check(z.positive())
const NameTagSchema = z.strictObject({ color: Color, background: Color })

type AssetFilter = 'smooth' | 'pixel'
type AssetSource = z.infer<typeof AssetSourceSchema>
type FrameRef = z.infer<typeof FrameRefSchema>
type AnimationSpec = z.infer<typeof AnimationSpecSchema>
type AssetManifest = z.infer<typeof AssetManifestSchema>
type AssetRef = z.infer<typeof AssetRefSchema>

interface LobbyTheme {
  manifest: AssetManifest
  tileSize: number
  floor: AssetRef | AssetRef[]
  wall: AssetRef | AssetRef[]
  portal: AssetRef
  background?: HexColor
  nameTag?: { color: HexColor; background: HexColor }
}

interface ResolvedTheme {
  theme: LobbyTheme
  fallbacks: string[]
  problems: string[]
}

/* @bypass maintainable/single-use-helper -- zod/mini ships no messages; this table owns the wording. */
const describeIssue = (issue: z.core.$ZodIssue): string => {
  switch (issue.code) {
    case 'invalid_type':
      return `expected ${issue.expected === 'int' ? 'an integer' : issue.expected}`
    case 'too_small':
      if (issue.origin === 'string') return 'must not be empty'
      if (issue.origin === 'array') return `needs at least ${issue.minimum} item`
      return issue.inclusive
        ? `must be at least ${issue.minimum}`
        : `must be greater than ${issue.minimum}`
    case 'invalid_format':
      return 'has an invalid format'
    case 'invalid_key':
      return 'is not a valid key (lower-case letters, digits, dots, and dashes; at most 64)'
    case 'unrecognized_keys':
      return `has unknown key(s) ${issue.keys.map((k) => `"${k}"`).join(', ')}`
    case 'invalid_value':
      return `must be one of ${issue.values.map(String).join(', ')}`
    case 'invalid_union':
      return 'options' in issue && Array.isArray(issue.options)
        ? `must be one of ${issue.options.join(', ')}`
        : 'does not match any allowed shape'
    case 'custom':
      return 'must be a #rrggbb colour in lower case'
    default:
      return issue.message
  }
}

const schemaProblems = (schema: z.ZodMiniType, value: unknown, root: string): string[] => {
  const result = schema.safeParse(value)
  if (result.success) return []
  return result.error.issues.map(
    (issue) => `${[root, ...issue.path.map(String)].join('.')}: ${describeIssue(issue)}`,
  )
}

const frameProblem = (
  manifest: AssetManifest,
  ref: { asset: string; frame?: number | string },
): string | null => {
  const asset = manifest.assets[ref.asset]
  if (!asset) return `refers to missing asset "${ref.asset}"`
  if (typeof ref.frame === 'string' && asset.kind !== 'atlas') {
    return `frame "${ref.frame}" needs an atlas, but "${ref.asset}" is ${asset.kind}`
  }
  if (typeof ref.frame !== 'number') return null
  if (asset.kind !== 'spritesheet')
    return `frame ${ref.frame} needs a spritesheet, but "${ref.asset}" is ${asset.kind}`
  if (asset.frameCount !== undefined && ref.frame >= asset.frameCount) {
    return `frame ${ref.frame} is outside "${ref.asset}" (${asset.frameCount} frames)`
  }
  return null
}

const validateManifest = (input: unknown): string[] => {
  const shapeProblems = schemaProblems(AssetManifestSchema, input, 'manifest')
  if (shapeProblems.length > 0) return shapeProblems

  const manifest = input as AssetManifest
  const problems: string[] = []
  for (const [key, { frames }] of Object.entries(manifest.animations ?? {})) {
    const at = `manifest.animations.${key}.frames`
    if (Array.isArray(frames)) {
      frames.forEach((ref, i) => {
        const problem = frameProblem(manifest, ref)
        if (problem) problems.push(`${at}.${i}: ${problem}`)
      })
      continue
    }
    if (frames.start > frames.end)
      problems.push(`${at}: start ${frames.start} is after end ${frames.end}`)
    const problem = frameProblem(manifest, { asset: frames.asset, frame: frames.end })
    if (problem) problems.push(`${at}: ${problem}`)
  }
  return problems
}

const FALLBACK = 'fallback.'
const TILE_ITEMS = ['floor', 'wall', 'portal'] as const
type TileItem = (typeof TILE_ITEMS)[number]

const tileProblems = (manifest: AssetManifest, item: TileItem, value: unknown): string[] => {
  const shape = schemaProblems(item === 'portal' ? AssetRefSchema : TileRefSchema, value, item)
  if (shape.length > 0) return shape

  const refs = [value].flat() as AssetRef[]
  return refs.flatMap((ref, i) => {
    const at = refs.length > 1 ? `${item}.${i}` : item
    const problem =
      'animation' in ref
        ? manifest.animations?.[ref.animation]
          ? null
          : `refers to missing animation "${ref.animation}"`
        : frameProblem(manifest, ref)
    return problem ? [`${at}: ${problem}`] : []
  })
}

const withFallbackKeys = <T extends AssetRef | AssetRef[]>(item: T): T => {
  const rename = (ref: AssetRef): AssetRef =>
    'animation' in ref
      ? { animation: FALLBACK + ref.animation }
      : { ...ref, asset: FALLBACK + ref.asset }
  return (Array.isArray(item) ? item.map(rename) : rename(item)) as T
}

const resolveTheme = (input: unknown, fallback: LobbyTheme): ResolvedTheme => {
  const data = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>

  const manifestProblems = validateManifest(data.manifest)
  if (manifestProblems.length > 0) {
    const everything = ['manifest', 'tileSize', ...TILE_ITEMS]
    return { theme: fallback, fallbacks: everything, problems: manifestProblems }
  }

  const manifest = structuredClone(data.manifest as AssetManifest)
  const fallbacks: string[] = []
  const problems: string[] = []

  const pick = <K extends keyof LobbyTheme>(
    item: K,
    check: (value: unknown) => string[],
    borrowed: () => LobbyTheme[K],
  ): LobbyTheme[K] => {
    const why = check(data[item])
    if (why.length === 0) return data[item] as LobbyTheme[K]
    fallbacks.push(item)
    problems.push(...why)
    return borrowed()
  }
  const optional = (schema: z.ZodMiniType, item: string) => (value: unknown) =>
    value === undefined ? [] : schemaProblems(schema, value, item)

  const theme: LobbyTheme = {
    manifest,
    tileSize: pick(
      'tileSize',
      (v) => schemaProblems(TileSizeSchema, v, 'tileSize'),
      () => fallback.tileSize,
    ),
    floor: pick(
      'floor',
      (v) => tileProblems(manifest, 'floor', v),
      () => withFallbackKeys(fallback.floor),
    ),
    wall: pick(
      'wall',
      (v) => tileProblems(manifest, 'wall', v),
      () => withFallbackKeys(fallback.wall),
    ),
    portal: pick(
      'portal',
      (v) => tileProblems(manifest, 'portal', v),
      () => withFallbackKeys(fallback.portal),
    ),
    background: pick('background', optional(Color, 'background'), () => fallback.background),
    nameTag: pick('nameTag', optional(NameTagSchema, 'nameTag'), () => fallback.nameTag),
  }

  if (TILE_ITEMS.some((item) => fallbacks.includes(item))) {
    for (const [key, source] of Object.entries(fallback.manifest.assets)) {
      manifest.assets[FALLBACK + key] = source
    }
    for (const [key, animation] of Object.entries(fallback.manifest.animations ?? {})) {
      const frames = Array.isArray(animation.frames)
        ? animation.frames.map((f) => ({ ...f, asset: FALLBACK + f.asset }))
        : { ...animation.frames, asset: FALLBACK + animation.frames.asset }
      manifest.animations = { ...manifest.animations, [FALLBACK + key]: { ...animation, frames } }
    }
  }

  return { theme, fallbacks, problems }
}

export { resolveTheme, validateManifest }
export type {
  AnimationSpec,
  AssetFilter,
  AssetManifest,
  AssetRef,
  AssetSource,
  FrameRef,
  LobbyTheme,
  ResolvedTheme,
}

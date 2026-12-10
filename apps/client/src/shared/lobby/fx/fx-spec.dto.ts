import * as z from 'zod/mini'
import { clamp } from '@/shared/helpers/index.ts'
import {
  FX_ANCHORS,
  FX_BLENDS,
  FX_COLOR_SLOTS,
  FX_DEFAULT_PALETTE,
  FX_DEPTHS,
  FX_GRADIENTS,
  FX_LIMITS,
  FX_MOTIFS,
  FX_MOTIONS,
  FX_PIECES,
  FX_SPRITES,
} from './fx.constants.ts'
import {
  cleanPictures,
  FxPictureSchema,
  withDefaultPictures,
  withPictureSprites,
} from './fx-picture.dto.ts'
import type { EffectSpec, FxIntensity, FxLayer, FxPalette, HexColor } from './fx.types.ts'

const FxLayerSchema = z.object({
  piece: z.enum(FX_PIECES),
  anchor: z.enum(FX_ANCHORS),
  depth: z.enum(FX_DEPTHS),
  motion: z.enum(FX_MOTIONS),
  motif: z.enum(FX_MOTIFS),
  sprite: z.enum(FX_SPRITES),
  color: z.enum(FX_COLOR_SLOTS),
  blend: z.enum(FX_BLENDS),
  scale: z.number(),
  count: z.number(),
  startMs: z.number(),
  durationMs: z.number(),
  spin: z.number(),
})

const FxPaletteSchema = z.object({
  primary: z.string(),
  secondary: z.string(),
  glow: z.string(),
  gradient: z.enum(FX_GRADIENTS),
})

const EffectSpecSchema = z.object({
  v: z.literal(1),
  kind: z.literal('effect'),
  name: z.string(),
  palette: FxPaletteSchema,
  durationMs: z.number(),
  shake: z.number(),
  flash: z.number(),
  layers: z.array(FxLayerSchema),
  pictures: z.array(FxPictureSchema),
})

type RawEffect = z.infer<typeof EffectSpecSchema>
type RawLayer = z.infer<typeof FxLayerSchema>

type EffectParse = { ok: true; spec: EffectSpec } | { ok: false; hints: string[] }

const CONTROL_CHARS = /[\p{Cc}\p{Cf}]/gu
const MARKUP_CHARS = /[<>{}\\]/g
const HEX = /^#[0-9a-f]{6}$/

const sanitizeText = (value: string, max: number): string =>
  value
    .normalize('NFC')
    .replace(CONTROL_CHARS, ' ')
    .replace(MARKUP_CHARS, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim()

const cleanColor = (value: string, fallback: HexColor): HexColor => {
  const lowered = value.trim().toLowerCase()
  return HEX.test(lowered) ? (lowered as HexColor) : fallback
}

const cleanPalette = (
  palette: RawEffect['palette'],
  fallback: FxPalette = FX_DEFAULT_PALETTE,
): FxPalette => ({
  primary: cleanColor(palette.primary, fallback.primary),
  secondary: cleanColor(palette.secondary, fallback.secondary),
  glow: cleanColor(palette.glow, fallback.glow),
  gradient: palette.gradient,
})

const toInt = (value: number, min: number, max: number): number =>
  clamp(Math.round(value), min, max)

const toIntensity = (value: number): FxIntensity =>
  toInt(value, 0, FX_LIMITS.intensityMax) as FxIntensity

const cleanLayer = (layer: RawLayer, specDurationMs: number): FxLayer => {
  const lastStart = Math.max(0, specDurationMs - FX_LIMITS.layerDurationMinMs)
  const startMs = toInt(layer.startMs, 0, lastStart)
  const durationMs = toInt(
    layer.durationMs,
    FX_LIMITS.layerDurationMinMs,
    Math.max(FX_LIMITS.layerDurationMinMs, specDurationMs - startMs),
  )
  return {
    piece: layer.piece,
    anchor: layer.anchor,
    depth: layer.depth,
    motion: layer.motion,
    motif: layer.motif,
    sprite: layer.sprite,
    color: layer.color,
    blend: layer.blend,
    scale: clamp(layer.scale, FX_LIMITS.scale.min, FX_LIMITS.scale.max),
    count: toInt(layer.count, FX_LIMITS.count.min, FX_LIMITS.count.max),
    startMs,
    durationMs,
    spin: clamp(layer.spin, FX_LIMITS.spin.min, FX_LIMITS.spin.max),
  }
}

const REASONS: Record<string, string> = {
  invalid_type: 'wrong type',
  invalid_value: 'not an allowed value',
  invalid_union: 'not an allowed value',
  too_small: 'too small',
  too_big: 'too big',
}

const hintFor = (issue: z.core.$ZodIssue): string => {
  const path =
    issue.path
      .map(String)
      .join('.')
      .replace(/[^A-Za-z0-9_.]/g, '_') || 'root'
  const received = 'input' in issue && issue.input === undefined
  return `${path.slice(0, 64)}: ${received ? 'required' : (REASONS[issue.code] ?? 'invalid')}`
}

const parseEffectSpec = (payload: unknown): EffectParse => {
  const parsed = EffectSpecSchema.safeParse(withDefaultPictures(payload))
  if (!parsed.success)
    return { ok: false, hints: parsed.error.issues.slice(0, FX_LIMITS.hintsMax).map(hintFor) }
  const raw = parsed.data
  if (raw.layers.length === 0) return { ok: false, hints: ['layers: too small'] }
  const cleanedPictures = cleanPictures(raw.pictures)
  const { pictures } = cleanedPictures
  const durationMs = toInt(
    raw.durationMs,
    FX_LIMITS.effectDurationMs.min,
    FX_LIMITS.effectDurationMs.max,
  )
  return {
    ok: true,
    spec: {
      v: 1,
      kind: 'effect',
      name: sanitizeText(raw.name, FX_LIMITS.nameMax) || FX_LIMITS.nameFallback,
      palette: cleanPalette(raw.palette),
      durationMs,
      shake: toIntensity(raw.shake),
      flash: toIntensity(raw.flash),
      layers: raw.layers
        .slice(0, FX_LIMITS.effectLayersMax)
        .map((layer) => withPictureSprites(cleanLayer(layer, durationMs), cleanedPictures)),
      ...(pictures.length > 0 ? { pictures } : {}),
    },
  }
}

const payloadFits = (payload: unknown): boolean => {
  try {
    return new TextEncoder().encode(JSON.stringify(payload)).length <= FX_LIMITS.payloadMaxBytes
  } catch {
    return false
  }
}

const readEffectSpec = (payload: unknown): EffectSpec | null => {
  if (!payloadFits(payload)) return null
  const parsed = parseEffectSpec(payload)
  return parsed.ok ? parsed.spec : null
}

export {
  cleanLayer,
  cleanPalette,
  EffectSpecSchema,
  FxLayerSchema,
  FxPaletteSchema,
  hintFor,
  parseEffectSpec,
  payloadFits,
  readEffectSpec,
  sanitizeText,
  toInt,
  toIntensity,
}
export type { EffectParse }

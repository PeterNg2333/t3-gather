import * as z from 'zod/mini'
import { clamp } from '@/shared/helpers/index.ts'
import { withinBudget } from './skill-budget.helper.ts'
import { cleanSkillEffect, SkillEffectSchema } from './skill-effect.dto.ts'
import {
  cleanLayer,
  cleanPalette,
  FxLayerSchema,
  FxPaletteSchema,
  hintFor,
  toIntensity,
} from '@/shared/lobby/fx/fx-spec.dto.ts'
import {
  cleanPictures,
  FX_PICTURE_LIMITS,
  FxPictureSchema,
  withDefaultPictures,
  withPictureSprites,
  type CleanPictures,
} from '@/shared/lobby/fx/fx-picture.dto.ts'
import { FX_LIMITS } from '@/shared/lobby/fx/fx.constants.ts'
import { SKILL_ELEMENT_PALETTES, SKILL_LIMITS } from './skill.constants.ts'
import type { EffectSpec, FxLayer } from '@/shared/lobby/fx/fx.types.ts'
import type { SkillSpec, SkillVisual, StoredSkillSpec } from './skill.types.ts'

const SkillVisualSchema = z.object({
  palette: FxPaletteSchema,
  shake: z.number(),
  flash: z.number(),
  phases: z.object({
    windup: z.array(FxLayerSchema),
    impact: z.array(FxLayerSchema),
    linger: z.array(FxLayerSchema),
  }),
  pictures: z.array(FxPictureSchema),
})

const { damageText, statusIcon, ...effectFields } = SkillEffectSchema.shape
const { palette, ...visualFields } = SkillVisualSchema.shape
const SkillSpecSchema = z.object({
  ...effectFields,
  palette,
  damageText,
  statusIcon,
  ...visualFields,
})

type SkillParse = { ok: true; spec: SkillSpec; adjusted: boolean } | { ok: false; hints: string[] }

const cleanPhase = (
  layers: readonly z.infer<typeof FxLayerSchema>[],
  room: number,
  pictures: CleanPictures,
): FxLayer[] =>
  layers
    .slice(0, Math.min(SKILL_LIMITS.phaseLayersMax, Math.max(0, room)))
    .map((layer) => withPictureSprites(cleanLayer(layer, SKILL_LIMITS.phaseMs), pictures))

const cleanSkillVisual = (
  raw: z.infer<typeof SkillVisualSchema>,
  element: SkillSpec['element'],
): SkillVisual | null => {
  const cleanedPictures = cleanPictures(raw.pictures)
  const { pictures } = cleanedPictures
  const windup = cleanPhase(raw.phases.windup, SKILL_LIMITS.layersMax, cleanedPictures)
  const impact = cleanPhase(
    raw.phases.impact,
    SKILL_LIMITS.layersMax - windup.length,
    cleanedPictures,
  )
  const linger = cleanPhase(
    raw.phases.linger,
    SKILL_LIMITS.layersMax - windup.length - impact.length,
    cleanedPictures,
  )
  if (windup.length + impact.length + linger.length === 0) return null
  return {
    palette: cleanPalette(raw.palette, SKILL_ELEMENT_PALETTES[element]),
    shake: toIntensity(raw.shake),
    flash: toIntensity(raw.flash),
    phases: { windup, impact, linger },
    ...(pictures.length > 0 ? { pictures } : {}),
  }
}

const readSkillVisual = (payload: unknown): SkillVisual | null => {
  const parsed = SkillVisualSchema.safeParse(withDefaultPictures(payload))
  return parsed.success ? cleanSkillVisual(parsed.data, 'neutral') : null
}

const parseSkillSpec = (payload: unknown): SkillParse => {
  const parsed = SkillSpecSchema.safeParse(withDefaultPictures(payload))
  if (!parsed.success)
    return { ok: false, hints: parsed.error.issues.slice(0, FX_LIMITS.hintsMax).map(hintFor) }
  const visual = cleanSkillVisual(parsed.data, parsed.data.element)
  if (!visual) return { ok: false, hints: ['phases: too small'] }
  const effect = cleanSkillEffect(parsed.data)
  return { ok: true, spec: { ...effect.spec, ...visual }, adjusted: effect.adjusted }
}

const skillParts = ({ palette, shake, flash, phases, pictures, ...effect }: SkillSpec) => ({
  effect,
  visual: { palette, shake, flash, phases, ...(pictures ? { pictures } : {}) },
})

const readSkillSpec = (payload: unknown): SkillSpec | null => {
  const parsed = parseSkillSpec(payload)
  return parsed.ok ? parsed.spec : null
}

const isValidSkill = (spec: SkillSpec): boolean => {
  const again = parseSkillSpec(spec)
  return again.ok && JSON.stringify(again.spec) === JSON.stringify(spec) && withinBudget(spec)
}

const storedSkill = ({ pictures, ...spec }: SkillSpec): StoredSkillSpec => ({
  ...spec,
  phases: JSON.stringify(spec.phases),
  ...(pictures && pictures.length > 0 ? { pictures: JSON.stringify(pictures) } : {}),
})

const unpackJson = (value: unknown, max: number): unknown => {
  if (typeof value !== 'string' || value.length > max) return value
  try {
    return JSON.parse(value) as unknown
  } catch {
    return value
  }
}

const unpackStoredSkill = (value: unknown): unknown => {
  if (typeof value !== 'object' || value === null || !('phases' in value)) return value
  return {
    ...value,
    phases: unpackJson(value.phases, SKILL_LIMITS.phasesJsonMax),
    ...('pictures' in value
      ? { pictures: unpackJson(value.pictures, FX_PICTURE_LIMITS.jsonMax) }
      : {}),
  }
}

const SkillDocSchema = z.object({
  revision: z.int().check(z.gte(1)),
  generatedAt: z.number().check(z.gte(0)),
  spec: z.pipe(
    z.unknown(),
    z.transform((value, context): SkillSpec => {
      const parsed = parseSkillSpec(unpackStoredSkill(value))
      if (parsed.ok) return parsed.spec
      context.issues.push({ code: 'custom', message: parsed.hints.join(', '), input: value })
      return z.NEVER
    }),
  ),
})

const skillPhaseEnd = (layers: readonly FxLayer[]): number =>
  layers.reduce((end, layer) => Math.max(end, layer.startMs + layer.durationMs), 0)

const skillToEffect = (spec: SkillSpec): EffectSpec => {
  const { windup, impact, linger } = spec.phases
  const layers = [
    ...windup,
    ...[...impact, ...linger].map((layer) => ({ ...layer, startMs: layer.startMs + spec.castMs })),
  ]
  const durationMs = clamp(
    Math.max(
      skillPhaseEnd(windup),
      spec.castMs + skillPhaseEnd(impact),
      spec.castMs + skillPhaseEnd(linger),
    ),
    FX_LIMITS.effectDurationMs.min,
    FX_LIMITS.effectDurationMs.max,
  )
  return {
    v: 1,
    kind: 'effect',
    name: spec.name,
    palette: spec.palette,
    durationMs,
    shake: spec.shake,
    flash: spec.flash,
    layers,
    ...(spec.pictures ? { pictures: spec.pictures } : {}),
  }
}

export {
  isValidSkill,
  parseSkillSpec,
  readSkillSpec,
  readSkillVisual,
  skillParts,
  SkillDocSchema,
  SkillSpecSchema,
  storedSkill,
  unpackStoredSkill,
  skillToEffect,
}
export type { SkillParse }

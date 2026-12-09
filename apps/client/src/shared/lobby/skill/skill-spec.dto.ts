import * as z from 'zod/mini'
import { clamp } from '@/shared/helpers/index.ts'
import { balanceSkill, hitDamageOf } from './skill-balance.helper.ts'
import { fitToBudget, withinBudget } from './skill-budget.helper.ts'
import {
  cleanLayer,
  cleanPalette,
  FxLayerSchema,
  FxPaletteSchema,
  hintFor,
  sanitizeText,
  toInt,
  toIntensity,
} from '@/shared/lobby/fx/fx-spec.dto.ts'
import {
  cleanPictures,
  FX_PICTURE_LIMITS,
  FxPictureSchema,
  withDefaultPictures,
  withPictureSprites,
} from '@/shared/lobby/fx/fx-picture.dto.ts'
import { FX_ELEMENTS, FX_LIMITS, FX_MOTIFS } from '@/shared/lobby/fx/fx.constants.ts'
import {
  SKILL_DAMAGE_TEXTS,
  SKILL_DELIVERIES,
  SKILL_ELEMENT_PALETTES,
  SKILL_KINDS,
  SKILL_LIMITS,
  SKILL_SHAPES,
  SKILL_STACKING,
  SKILL_STATUS_BY_KIND,
  SKILL_STATUS_LIMITS,
  SKILL_STATUSES,
} from './skill.constants.ts'
import type { EffectSpec, FxLayer, FxPicture } from '@/shared/lobby/fx/fx.types.ts'
import type { SkillSpec, StoredSkillSpec } from './skill.types.ts'

const SkillSpecSchema = z.object({
  v: z.literal(1),
  kind: z.literal('skill'),
  name: z.string(),
  flavor: z.string(),
  skillKind: z.enum(SKILL_KINDS),
  element: z.enum(FX_ELEMENTS),
  shape: z.enum(SKILL_SHAPES),
  rangeTiles: z.number(),
  radiusTiles: z.number(),
  delivery: z.enum(SKILL_DELIVERIES),
  castMs: z.number(),
  hits: z.number(),
  tickMs: z.number(),
  damage: z.number(),
  status: z.object({
    type: z.enum(SKILL_STATUSES),
    magnitude: z.number(),
    durationMs: z.number(),
  }),
  stacking: z.enum(SKILL_STACKING),
  cooldownMs: z.number(),
  palette: FxPaletteSchema,
  damageText: z.enum(SKILL_DAMAGE_TEXTS),
  statusIcon: z.enum(FX_MOTIFS),
  shake: z.number(),
  flash: z.number(),
  phases: z.object({
    windup: z.array(FxLayerSchema),
    impact: z.array(FxLayerSchema),
    linger: z.array(FxLayerSchema),
  }),
  pictures: z.array(FxPictureSchema),
})

type SkillParse = { ok: true; spec: SkillSpec; adjusted: boolean } | { ok: false; hints: string[] }

const FLEXIBLE_SHAPES = ['single', 'line', 'cone', 'circle'] as const

const cleanPhase = (
  layers: readonly z.infer<typeof FxLayerSchema>[],
  room: number,
  pictures: readonly FxPicture[],
): FxLayer[] =>
  layers
    .slice(0, Math.min(SKILL_LIMITS.phaseLayersMax, Math.max(0, room)))
    .map((layer) => withPictureSprites(cleanLayer(layer, SKILL_LIMITS.phaseMs), pictures))

const parseSkillSpec = (payload: unknown): SkillParse => {
  const parsed = SkillSpecSchema.safeParse(withDefaultPictures(payload))
  if (!parsed.success)
    return { ok: false, hints: parsed.error.issues.slice(0, FX_LIMITS.hintsMax).map(hintFor) }
  const raw = parsed.data
  const pictures = cleanPictures(raw.pictures)
  const windup = cleanPhase(raw.phases.windup, SKILL_LIMITS.layersMax, pictures)
  const impact = cleanPhase(raw.phases.impact, SKILL_LIMITS.layersMax - windup.length, pictures)
  const linger = cleanPhase(
    raw.phases.linger,
    SKILL_LIMITS.layersMax - windup.length - impact.length,
    pictures,
  )
  if (windup.length + impact.length + linger.length === 0)
    return { ok: false, hints: ['phases: too small'] }
  const selfOnly = raw.skillKind === 'defence' || raw.skillKind === 'buff'
  const shape = selfOnly ? 'self' : raw.shape === 'self' ? 'single' : raw.shape
  const flexible = (FLEXIBLE_SHAPES as readonly string[]).includes(shape)
  const statusType = SKILL_STATUS_BY_KIND[raw.skillKind].includes(raw.status.type)
    ? raw.status.type
    : 'none'
  const statusLimits = SKILL_STATUS_LIMITS[statusType]
  const step = SKILL_LIMITS.statusStepMs
  const base: SkillSpec = {
    v: 1,
    kind: 'skill',
    name: sanitizeText(raw.name, FX_LIMITS.nameMax) || FX_LIMITS.nameFallback,
    flavor: sanitizeText(raw.flavor, SKILL_LIMITS.flavorMax),
    skillKind: raw.skillKind,
    element: raw.element,
    shape,
    rangeTiles: flexible
      ? toInt(raw.rangeTiles, SKILL_LIMITS.rangeTiles.min + 1, SKILL_LIMITS.rangeTiles.max)
      : 0,
    radiusTiles:
      shape === 'circle'
        ? toInt(raw.radiusTiles, SKILL_LIMITS.radiusTiles.min, SKILL_LIMITS.radiusTiles.max)
        : 0,
    delivery: raw.delivery,
    castMs: toInt(raw.castMs, SKILL_LIMITS.castMs.min, SKILL_LIMITS.castMs.max),
    hits: toInt(raw.hits, SKILL_LIMITS.hits.min, SKILL_LIMITS.hits.max),
    tickMs: toInt(raw.tickMs, SKILL_LIMITS.tickMs.min, SKILL_LIMITS.tickMs.max),
    damage: selfOnly ? 0 : toInt(raw.damage, SKILL_LIMITS.damage.min, SKILL_LIMITS.damage.max),
    status: {
      type: statusType,
      magnitude: toInt(
        raw.status.magnitude,
        statusLimits.magnitude.min,
        statusLimits.magnitude.max,
      ),
      durationMs:
        Math.round(
          clamp(raw.status.durationMs, statusLimits.durationMs.min, statusLimits.durationMs.max) /
            step,
        ) * step,
    },
    stacking: raw.stacking,
    cooldownMs: toInt(raw.cooldownMs, SKILL_LIMITS.cooldownMs.min, SKILL_LIMITS.cooldownMs.max),
    palette: cleanPalette(raw.palette, SKILL_ELEMENT_PALETTES[raw.element]),
    damageText: raw.damageText,
    statusIcon: raw.statusIcon,
    shake: toIntensity(raw.shake),
    flash: toIntensity(raw.flash),
    phases: { windup, impact, linger },
    ...(pictures.length > 0 ? { pictures } : {}),
  }
  const fitted = fitToBudget(balanceSkill(base))
  const toned = base.damage > hitDamageOf(base)
  return { ok: true, spec: fitted.spec, adjusted: fitted.adjusted || toned }
}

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
  SkillDocSchema,
  SkillSpecSchema,
  storedSkill,
  unpackStoredSkill,
  skillToEffect,
}
export type { SkillParse }

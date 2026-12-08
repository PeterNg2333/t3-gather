import * as z from 'zod/mini'
import { clamp } from '@/shared/helpers/index.ts'
import { fitToBudget, withinBudget } from './fx-budget.helper.ts'
import {
  cleanLayer,
  cleanPalette,
  FxLayerSchema,
  FxPaletteSchema,
  hintFor,
  sanitizeText,
  toInt,
  toIntensity,
} from './fx-spec.dto.ts'
import {
  FX_ELEMENTS,
  FX_LIMITS,
  FX_MOTIFS,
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
} from './fx.constants.ts'
import type { EffectSpec, FxLayer, SkillSpec, SkillStatus } from './fx.types.ts'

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
})

type SkillParse = { ok: true; spec: SkillSpec; adjusted: boolean } | { ok: false; hints: string[] }

const FLEXIBLE_SHAPES = ['single', 'line', 'cone', 'circle'] as const

const cleanStatus = (kind: SkillSpec['skillKind'], status: SkillStatus): SkillStatus => {
  const type = SKILL_STATUS_BY_KIND[kind].includes(status.type) ? status.type : 'none'
  const limits = SKILL_STATUS_LIMITS[type]
  const step = SKILL_LIMITS.statusStepMs
  return {
    type,
    magnitude: toInt(status.magnitude, limits.magnitude.min, limits.magnitude.max),
    durationMs:
      Math.round(clamp(status.durationMs, limits.durationMs.min, limits.durationMs.max) / step) *
      step,
  }
}

const cleanPhase = (layers: readonly z.infer<typeof FxLayerSchema>[], room: number): FxLayer[] =>
  layers
    .slice(0, Math.min(SKILL_LIMITS.phaseLayersMax, Math.max(0, room)))
    .map((layer) => cleanLayer(layer, SKILL_LIMITS.phaseMs))

const parseSkillSpec = (payload: unknown): SkillParse => {
  const parsed = SkillSpecSchema.safeParse(payload)
  if (!parsed.success)
    return { ok: false, hints: parsed.error.issues.slice(0, FX_LIMITS.hintsMax).map(hintFor) }
  const raw = parsed.data
  const windup = cleanPhase(raw.phases.windup, SKILL_LIMITS.layersMax)
  const impact = cleanPhase(raw.phases.impact, SKILL_LIMITS.layersMax - windup.length)
  const linger = cleanPhase(
    raw.phases.linger,
    SKILL_LIMITS.layersMax - windup.length - impact.length,
  )
  if (windup.length + impact.length + linger.length === 0)
    return { ok: false, hints: ['phases: too small'] }
  const selfOnly = raw.skillKind === 'defence' || raw.skillKind === 'buff'
  const shape = selfOnly ? 'self' : raw.shape === 'self' ? 'single' : raw.shape
  const flexible = (FLEXIBLE_SHAPES as readonly string[]).includes(shape)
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
    status: cleanStatus(raw.skillKind, raw.status),
    stacking: raw.stacking,
    cooldownMs: toInt(raw.cooldownMs, SKILL_LIMITS.cooldownMs.min, SKILL_LIMITS.cooldownMs.max),
    palette: cleanPalette(raw.palette, SKILL_ELEMENT_PALETTES[raw.element]),
    damageText: raw.damageText,
    statusIcon: raw.statusIcon,
    shake: toIntensity(raw.shake),
    flash: toIntensity(raw.flash),
    phases: { windup, impact, linger },
  }
  const fitted = fitToBudget(base)
  return { ok: true, spec: fitted.spec, adjusted: fitted.adjusted }
}

const isValidSkill = (spec: SkillSpec): boolean => {
  const again = parseSkillSpec(spec)
  return again.ok && JSON.stringify(again.spec) === JSON.stringify(spec) && withinBudget(spec)
}

const SkillDocSchema = z.object({
  revision: z.int().check(z.gte(1)),
  generatedAt: z.number().check(z.gte(0)),
  spec: z.custom<SkillSpec>((value) => parseSkillSpec(value).ok),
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
  }
}

export { isValidSkill, parseSkillSpec, SkillDocSchema, SkillSpecSchema, skillToEffect }
export type { SkillParse }

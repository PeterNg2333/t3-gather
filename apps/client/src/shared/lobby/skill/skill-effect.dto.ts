import * as z from 'zod/mini'
import { clamp } from '@/shared/helpers/index.ts'
import { FX_ELEMENTS, FX_LIMITS, FX_MOTIFS } from '@/shared/lobby/fx/fx.constants.ts'
import { sanitizeText, toInt } from '@/shared/lobby/fx/fx-spec.dto.ts'
import { balanceSkill, hitDamageOf } from './skill-balance.helper.ts'
import { fitToBudget, type BudgetFit } from './skill-budget.helper.ts'
import {
  SKILL_DAMAGE_TEXTS,
  SKILL_DELIVERIES,
  SKILL_KINDS,
  SKILL_LIMITS,
  SKILL_SHAPES,
  SKILL_STACKING,
  SKILL_STATUS_BY_KIND,
  SKILL_STATUS_LIMITS,
  SKILL_STATUSES,
} from './skill.constants.ts'
import type { SkillEffect } from './skill.types.ts'

const SkillEffectSchema = z.object({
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
  damageText: z.enum(SKILL_DAMAGE_TEXTS),
  statusIcon: z.enum(FX_MOTIFS),
})

const FLEXIBLE_SHAPES = ['single', 'line', 'cone', 'circle'] as const

const cleanSkillEffect = (raw: z.infer<typeof SkillEffectSchema>): BudgetFit<SkillEffect> => {
  const selfOnly = raw.skillKind === 'defence' || raw.skillKind === 'buff'
  const shape = selfOnly ? 'self' : raw.shape === 'self' ? 'single' : raw.shape
  const flexible = (FLEXIBLE_SHAPES as readonly string[]).includes(shape)
  const statusType = SKILL_STATUS_BY_KIND[raw.skillKind].includes(raw.status.type)
    ? raw.status.type
    : 'none'
  const limits = SKILL_STATUS_LIMITS[statusType]
  const step = SKILL_LIMITS.statusStepMs
  const base: SkillEffect = {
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
      magnitude: toInt(raw.status.magnitude, limits.magnitude.min, limits.magnitude.max),
      durationMs:
        Math.round(
          clamp(raw.status.durationMs, limits.durationMs.min, limits.durationMs.max) / step,
        ) * step,
    },
    stacking: raw.stacking,
    cooldownMs: toInt(raw.cooldownMs, SKILL_LIMITS.cooldownMs.min, SKILL_LIMITS.cooldownMs.max),
    damageText: raw.damageText,
    statusIcon: raw.statusIcon,
  }
  const fitted = fitToBudget(balanceSkill(base))
  return { spec: fitted.spec, adjusted: fitted.adjusted || base.damage > hitDamageOf(base) }
}

const readSkillEffect = (value: unknown): SkillEffect | null => {
  const parsed = SkillEffectSchema.safeParse(value)
  return parsed.success ? cleanSkillEffect(parsed.data).spec : null
}

export { cleanSkillEffect, readSkillEffect, SkillEffectSchema }

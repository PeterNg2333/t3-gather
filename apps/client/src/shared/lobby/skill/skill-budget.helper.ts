import { clamp } from '@/shared/helpers/index.ts'
import { SKILL_LIMITS, SKILL_STATUS_LIMITS } from './skill.constants.ts'
import type { SkillEffect, SkillRarity, SkillSpec } from './skill.types.ts'

const AREA4_BASE = { single: 4, line: 5, cone: 6, circle: 4, self: 4 } as const

const areaFour = (spec: Pick<SkillSpec, 'shape' | 'radiusTiles'>): number =>
  spec.shape === 'circle' ? AREA4_BASE.circle + spec.radiusTiles : AREA4_BASE[spec.shape]

const statusCost100 = (status: SkillSpec['status']): number => {
  const steps = status.durationMs / SKILL_LIMITS.statusStepMs
  switch (status.type) {
    case 'knockback':
      return 500
    case 'shield':
      return 80 * status.magnitude
    case 'guard':
      return 5 * status.magnitude * steps
    case 'haste':
      return 3 * status.magnitude * steps
    case 'slow':
      return 5 * status.magnitude * steps
    case 'freeze':
      return 300 * steps
    case 'silence':
      return 150 * steps
    default:
      return 0
  }
}

const power100 = (spec: SkillEffect): number =>
  25 * spec.damage * spec.hits * areaFour(spec) + statusCost100(spec.status)

const powerOf = (spec: SkillEffect): number => power100(spec) / 100

const cooldownFloorMs = (spec: SkillEffect): number =>
  Math.max(
    Math.ceil((power100(spec) * 10) / SKILL_LIMITS.powerPerSecond),
    spec.status.durationMs * SKILL_LIMITS.statusUptimeDivisor,
  )

const withinBudget = (spec: SkillEffect): boolean =>
  power100(spec) <= SKILL_LIMITS.powerMax * 100 &&
  spec.cooldownMs >= cooldownFloorMs(spec) &&
  spec.damage * spec.hits <= SKILL_LIMITS.totalDamageMax

const rarityOf = (spec: SkillSpec): SkillRarity => {
  const share = powerOf(spec) / SKILL_LIMITS.powerMax
  if (share < 0.35) return 'common'
  if (share < 0.6) return 'rare'
  if (share < 0.85) return 'epic'
  return 'legendary'
}

interface BudgetFit<TSpec extends SkillEffect = SkillSpec> {
  spec: TSpec
  adjusted: boolean
}

const fitToBudget = <TSpec extends SkillEffect>(input: TSpec): BudgetFit<TSpec> => {
  const spec: TSpec = { ...input, status: { ...input.status } }
  const limits = SKILL_STATUS_LIMITS[spec.status.type]
  while (
    spec.damage * spec.hits > SKILL_LIMITS.totalDamageMax ||
    power100(spec) > SKILL_LIMITS.powerMax * 100
  ) {
    if (spec.damage > 1) spec.damage -= 1
    else if (spec.hits > SKILL_LIMITS.hits.min) spec.hits -= 1
    else if (spec.status.magnitude > limits.magnitude.min) spec.status.magnitude -= 1
    else if (spec.status.durationMs > limits.durationMs.min)
      spec.status.durationMs -= SKILL_LIMITS.statusStepMs
    else break
  }
  spec.cooldownMs = clamp(
    Math.max(spec.cooldownMs, cooldownFloorMs(spec)),
    SKILL_LIMITS.cooldownMs.min,
    SKILL_LIMITS.cooldownMs.max,
  )
  const adjusted =
    spec.damage !== input.damage ||
    spec.hits !== input.hits ||
    spec.cooldownMs !== input.cooldownMs ||
    spec.status.magnitude !== input.status.magnitude ||
    spec.status.durationMs !== input.status.durationMs
  return { spec, adjusted }
}

export {
  areaFour,
  cooldownFloorMs,
  fitToBudget,
  power100,
  powerOf,
  rarityOf,
  statusCost100,
  withinBudget,
}
export type { BudgetFit }

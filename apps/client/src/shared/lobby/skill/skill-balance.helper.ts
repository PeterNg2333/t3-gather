import { clamp } from '@/shared/helpers/index.ts'
import { areaFour, cooldownFloorMs, statusCost100 } from './skill-budget.helper.ts'
import { SKILL_BALANCE, SKILL_LIMITS } from './skill.constants.ts'
import type { SkillEffect, SkillStatus } from './skill.types.ts'

interface TradeOff {
  slowPct: number
  exposedPct: number
}

const castDamageOf = (kind: SkillEffect['skillKind']): number => SKILL_BALANCE.castDamage[kind]

const hitDamageOf = (spec: Pick<SkillEffect, 'skillKind' | 'hits'>): number =>
  Math.ceil(castDamageOf(spec.skillKind) / Math.max(1, spec.hits))

const tradeOffOf = (status: SkillStatus): TradeOff => {
  switch (status.type) {
    case 'shield':
      return {
        slowPct: Math.round(status.magnitude * SKILL_BALANCE.shieldSlowPerPoint),
        exposedPct: 0,
      }
    case 'guard':
      return { slowPct: status.magnitude, exposedPct: 0 }
    case 'haste':
      return { slowPct: 0, exposedPct: status.magnitude }
    default:
      return { slowPct: 0, exposedPct: 0 }
  }
}

const strategicCooldownMs = (spec: SkillEffect): number => {
  const { baseMs, areaStepMs, rangeTileMs, baseArea4 } = SKILL_BALANCE.cooldown
  const area = Math.max(0, areaFour(spec) - baseArea4) * areaStepMs
  const statusMs = Math.ceil((statusCost100(spec.status) * 10) / SKILL_LIMITS.powerPerSecond)
  return baseMs + area + spec.rangeTiles * rangeTileMs - spec.castMs + statusMs
}

const balanceSkill = <TSpec extends SkillEffect>(spec: TSpec): TSpec => {
  const fixed = { ...spec, damage: hitDamageOf(spec) }
  return {
    ...fixed,
    cooldownMs: clamp(
      Math.max(strategicCooldownMs(fixed), cooldownFloorMs(fixed)),
      SKILL_LIMITS.cooldownMs.min,
      SKILL_LIMITS.cooldownMs.max,
    ),
  }
}

export { balanceSkill, castDamageOf, hitDamageOf, strategicCooldownMs, tradeOffOf }
export type { TradeOff }

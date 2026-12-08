import { clamp } from '@/shared/helpers/index.ts'
import { SKILL_ELEMENT_PALETTES } from './skill.constants.ts'
import type { SkillSpec } from './skill.types.ts'

const COMBAT_TEXT = {
  maxOnScreen: 10,
  baseScale: 1,
  maxScale: 1.7,
  scalePerDamage: 0.025,
  critScale: 1.45,
  riseTiles: 1.1,
  riseMs: 900,
  reducedRiseMs: 600,
  blocked: { color: '#cbd5e1', scale: 0.85 },
  crit: { color: '#ffd23f' },
  stroke: '#0f172a',
  strokeWidth: 4,
} as const

interface CombatLabel {
  text: string
  color: string
  scale: number
  burst: boolean
}

const damageLabel = (
  spec: Pick<SkillSpec, 'damageText' | 'element' | 'palette'>,
  dealt: number,
  incoming: number,
): CombatLabel | null => {
  if (spec.damageText === 'none' || incoming <= 0) return null
  if (dealt <= 0) {
    return { text: 'Blocked', ...COMBAT_TEXT.blocked, burst: false }
  }
  const byValue = clamp(
    COMBAT_TEXT.baseScale + dealt * COMBAT_TEXT.scalePerDamage,
    COMBAT_TEXT.baseScale,
    COMBAT_TEXT.maxScale,
  )
  const element = SKILL_ELEMENT_PALETTES[spec.element]?.primary ?? spec.palette.primary
  if (spec.damageText === 'crit')
    return {
      text: `${dealt}!`,
      color: COMBAT_TEXT.crit.color,
      scale: Math.max(byValue, COMBAT_TEXT.critScale),
      burst: true,
    }
  return {
    text: `-${dealt}`,
    color: element,
    scale: byValue,
    burst: spec.damageText === 'starburst',
  }
}

export { COMBAT_TEXT, damageLabel }
export type { CombatLabel }

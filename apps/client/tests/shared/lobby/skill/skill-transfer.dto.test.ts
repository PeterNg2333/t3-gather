import { describe, expect, test } from 'vitest'
import { readSkillEffect } from '@/shared/lobby/skill/skill-effect.dto.ts'
import { readSkillSpec, readSkillVisual, skillParts } from '@/shared/lobby/skill/skill-spec.dto.ts'
import { SKILL_TRANSFER } from '@/shared/lobby/skill/skill.constants.ts'
import { skillOf } from './skill.fixture.ts'

describe('independent skill effect and visual data', () => {
  test('each part round-trips independently and reconstructs the saved skill', () => {
    const skill = readSkillSpec(skillOf())!
    const parts = skillParts(skill)
    const effect = readSkillEffect(parts.effect)
    const visual = readSkillVisual(parts.visual)
    expect(effect).not.toHaveProperty('phases')
    expect(effect).not.toHaveProperty('pictures')
    expect(visual).not.toHaveProperty('damage')
    expect({ ...effect, ...visual }).toEqual(skill)
  })

  test('combat power is cleaned without requiring any visuals', () => {
    const { effect } = skillParts(skillOf({ damage: 30, hits: 5, cooldownMs: 4000 }))
    expect(readSkillEffect(effect)).toMatchObject({ damage: 12, hits: 5 })
    expect(readSkillVisual({})).toBeNull()
    expect(readSkillEffect({ ...effect, skillKind: 'unknown' })).toBeNull()
  })

  test('maximum drawings and phases fit the separate transport limits', () => {
    const base = skillOf()
    const picture = {
      size: 16,
      colors: Array.from({ length: 6 }, () => '#ffffff'),
      rows: Array.from({ length: 16 }, () => '1234561234561234'),
    }
    const layer = { ...base.phases.impact[0]!, sprite: 'custom2' as const }
    const skill = readSkillSpec({
      ...base,
      name: '☕'.repeat(48),
      flavor: '☕'.repeat(120),
      phases: { windup: [layer, layer, layer], impact: [layer, layer, layer], linger: [layer] },
      pictures: [picture, picture],
    })!
    const { effect, visual } = skillParts(skill)
    expect(JSON.stringify(effect).length).toBeLessThanOrEqual(SKILL_TRANSFER.effectJsonMax)
    expect(JSON.stringify(visual).length).toBeLessThanOrEqual(SKILL_TRANSFER.visualJsonMax)
    console.info(
      JSON.stringify({
        effectBytes: new TextEncoder().encode(JSON.stringify(effect)).length,
        visualBytes: new TextEncoder().encode(JSON.stringify(visual)).length,
      }),
    )
    expect(readSkillEffect(effect)).not.toBeNull()
    expect(readSkillVisual(visual)?.pictures).toHaveLength(2)
  })
})

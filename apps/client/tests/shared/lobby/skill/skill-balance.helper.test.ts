import { describe, expect, test } from 'vitest'
import {
  balanceSkill,
  castDamageOf,
  hitDamageOf,
  strategicCooldownMs,
  tradeOffOf,
} from '@/shared/lobby/skill/skill-balance.helper.ts'
import { withinBudget } from '@/shared/lobby/skill/skill-budget.helper.ts'
import { SKILL_BALANCE, SKILL_LIMITS } from '@/shared/lobby/skill/skill.constants.ts'
import { isValidSkill, parseSkillSpec } from '@/shared/lobby/skill/skill-spec.dto.ts'
import type { SkillSpec } from '@/shared/lobby/skill/skill.types.ts'
import { skillOf } from './skill.fixture.ts'

const NO_STATUS = { type: 'none', magnitude: 0, durationMs: 0 } as const
const SHAPES = ['single', 'line', 'cone', 'circle'] as const

const parsed = (changes: Partial<SkillSpec>): SkillSpec => {
  const result = parseSkillSpec(skillOf(changes))
  if (!result.ok) throw new Error(result.hints.join(', '))
  return result.spec
}

describe('skill balance', () => {
  test('every attack deals 15 per cast and every debuff 5, however the hits are split', () => {
    expect(castDamageOf('attack')).toBe(15)
    expect(castDamageOf('debuff')).toBe(5)
    expect(castDamageOf('defence')).toBe(0)
    expect(castDamageOf('buff')).toBe(0)
    for (let hits = SKILL_LIMITS.hits.min; hits <= SKILL_LIMITS.hits.max; hits += 1) {
      const perHit = hitDamageOf({ skillKind: 'attack', hits })
      expect(perHit * hits).toBeGreaterThanOrEqual(15)
      expect(perHit * (hits - 1)).toBeLessThan(15)
    }
  })

  test('the damage T3 asks for is ignored, so a maximum-damage request gains nothing', () => {
    const asked = parsed({ damage: 30, hits: 1 })
    const modest = parsed({ damage: 1, hits: 1 })
    expect(asked.damage).toBe(modest.damage)
    expect(asked.damage).toBe(15)
  })

  test('defence slows its caster by the same amount, and haste exposes its caster', () => {
    expect(tradeOffOf({ type: 'guard', magnitude: 30, durationMs: 1000 })).toEqual({
      slowPct: 30,
      exposedPct: 0,
    })
    expect(tradeOffOf({ type: 'shield', magnitude: 40, durationMs: 1000 })).toEqual({
      slowPct: 40 * SKILL_BALANCE.shieldSlowPerPoint,
      exposedPct: 0,
    })
    expect(tradeOffOf({ type: 'haste', magnitude: 25, durationMs: 1000 })).toEqual({
      slowPct: 0,
      exposedPct: 25,
    })
    for (const type of ['none', 'knockback', 'slow', 'freeze', 'silence'] as const)
      expect(tradeOffOf({ type, magnitude: 1, durationMs: 100 })).toEqual({
        slowPct: 0,
        exposedPct: 0,
      })
  })

  test('a bigger area or a longer range costs cooldown, and a longer wind-up saves it', () => {
    const base = skillOf({ shape: 'circle', radiusTiles: 1, rangeTiles: 4, castMs: 300 })
    const cooldown = (changes: Partial<SkillSpec>) =>
      strategicCooldownMs({ ...base, status: NO_STATUS, ...changes })
    expect(cooldown({ radiusTiles: 3 })).toBeGreaterThan(cooldown({}))
    expect(cooldown({ rangeTiles: 8 })).toBeGreaterThan(cooldown({}))
    expect(cooldown({ castMs: 1200 })).toBeLessThan(cooldown({}))
    expect(cooldown({ shape: 'single', radiusTiles: 0 })).toBeLessThan(cooldown({ shape: 'cone' }))
  })

  test('a stronger or longer status costs more cooldown', () => {
    const slow = (magnitude: number, durationMs: number) =>
      parsed({ skillKind: 'debuff', status: { type: 'slow', magnitude, durationMs } }).cooldownMs
    expect(slow(40, 3000)).toBeGreaterThan(slow(10, 3000))
    expect(slow(20, 3000)).toBeGreaterThan(slow(20, 1000))
  })

  test('balancing is stable, and every balanced skill still passes the save rules', () => {
    for (const shape of SHAPES)
      for (const rangeTiles of [1, 4, 8])
        for (const castMs of [0, 700, 1500])
          for (const hits of [1, 3, 5]) {
            const spec = parsed({
              shape,
              radiusTiles: shape === 'circle' ? 3 : 0,
              rangeTiles,
              castMs,
              hits,
              status: NO_STATUS,
            })
            expect(balanceSkill(spec)).toEqual(spec)
            expect(withinBudget(spec)).toBe(true)
            expect(isValidSkill(spec)).toBe(true)
            expect(spec.cooldownMs).toBeGreaterThanOrEqual(SKILL_LIMITS.cooldownMs.min)
            expect(spec.cooldownMs).toBeLessThanOrEqual(SKILL_LIMITS.cooldownMs.max)
          }
    for (const status of [
      { type: 'guard', magnitude: 30, durationMs: 6000 },
      { type: 'shield', magnitude: 40, durationMs: 6000 },
    ] as const) {
      const spec = parsed({ skillKind: 'defence', status })
      expect(withinBudget(spec)).toBe(true)
      expect(spec.cooldownMs).toBeGreaterThanOrEqual(2 * status.durationMs)
    }
  })
})

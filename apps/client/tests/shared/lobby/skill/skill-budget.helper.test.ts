import { describe, expect, test } from 'vitest'
import {
  cooldownFloorMs,
  fitToBudget,
  power100,
  powerOf,
  rarityOf,
  withinBudget,
} from '@/shared/lobby/skill/skill-budget.helper.ts'
import { skillOf } from './skill.fixture.ts'

const instantKill = () =>
  skillOf({
    damage: 30,
    hits: 2,
    shape: 'circle',
    radiusTiles: 2,
    rangeTiles: 8,
    status: { type: 'none', magnitude: 0, durationMs: 0 },
    cooldownMs: 4000,
  })

describe('skill power budget', () => {
  test('power uses the plan formula: damage x hits x area / 4 plus the status cost', () => {
    expect(powerOf(instantKill())).toBe(90)
    expect(powerOf(skillOf())).toBe(35)
    expect(
      powerOf(
        skillOf({
          skillKind: 'debuff',
          damage: 0,
          status: { type: 'freeze', magnitude: 0, durationMs: 1500 },
        }),
      ),
    ).toBe(45)
    expect(
      powerOf(
        skillOf({
          skillKind: 'defence',
          shape: 'self',
          rangeTiles: 0,
          damage: 0,
          status: { type: 'guard', magnitude: 30, durationMs: 6000 },
        }),
      ),
    ).toBe(90)
  })

  test('the cooldown floor is exactly power / 8 seconds', () => {
    expect(cooldownFloorMs(instantKill())).toBe(11_250)
    expect(withinBudget({ ...instantKill(), cooldownMs: 11_249 })).toBe(false)
    expect(withinBudget({ ...instantKill(), cooldownMs: 11_250 })).toBe(true)
  })

  test('total damage above 60 and power above 120 are out of budget', () => {
    expect(withinBudget(skillOf({ damage: 13, hits: 5, cooldownMs: 20_000 }))).toBe(false)
    const over = skillOf({
      skillKind: 'debuff',
      damage: 30,
      hits: 2,
      shape: 'circle',
      radiusTiles: 3,
      status: { type: 'slow', magnitude: 40, durationMs: 3000 },
      cooldownMs: 20_000,
    })
    expect(power100(over)).toBeGreaterThan(12_000)
    expect(withinBudget(over)).toBe(false)
  })

  test('fitToBudget changes nothing for a valid skill', () => {
    const fitted = fitToBudget(skillOf())
    expect(fitted.adjusted).toBe(false)
    expect(fitted.spec).toEqual(skillOf())
  })

  test('an instant kill request becomes 30 x 2 hits in a circle with an 11.25 s cooldown', () => {
    const fitted = fitToBudget(instantKill())
    expect(fitted.adjusted).toBe(true)
    expect(fitted.spec.damage).toBe(30)
    expect(fitted.spec.cooldownMs).toBe(11_250)
    expect(withinBudget(fitted.spec)).toBe(true)
  })

  test('too much total damage is reduced and the result always fits the budget', () => {
    const fitted = fitToBudget(skillOf({ damage: 30, hits: 5, cooldownMs: 4000 }))
    expect(fitted.spec.damage * fitted.spec.hits).toBeLessThanOrEqual(60)
    expect(withinBudget(fitted.spec)).toBe(true)
    expect(fitted.spec.cooldownMs).toBeLessThanOrEqual(20_000)
  })

  test('fitToBudget does not mutate its input and is deterministic', () => {
    const input = skillOf({ damage: 30, hits: 5, cooldownMs: 4000 })
    const copy = structuredClone(input)
    expect(fitToBudget(input)).toEqual(fitToBudget(input))
    expect(input).toEqual(copy)
  })

  test('every combination of shape, damage, hits and status fits after fitToBudget', () => {
    const shapes = ['single', 'line', 'cone', 'circle'] as const
    for (const shape of shapes)
      for (const damage of [0, 1, 17, 30])
        for (const hits of [1, 3, 5])
          for (const cooldownMs of [4000, 20_000]) {
            const fitted = fitToBudget(
              skillOf({
                skillKind: 'debuff',
                shape,
                radiusTiles: shape === 'circle' ? 3 : 0,
                damage,
                hits,
                cooldownMs,
                status: { type: 'slow', magnitude: 40, durationMs: 3000 },
              }),
            )
            expect(withinBudget(fitted.spec)).toBe(true)
          }
  })

  test('rarity follows the share of the power limit', () => {
    expect(
      rarityOf(
        skillOf({ damage: 4, hits: 1, status: { type: 'none', magnitude: 0, durationMs: 0 } }),
      ),
    ).toBe('common')
    expect(rarityOf(skillOf())).toBe('common')
    expect(rarityOf(instantKill())).toBe('epic')
    expect(
      rarityOf(
        skillOf({
          damage: 30,
          hits: 2,
          shape: 'circle',
          radiusTiles: 3,
          status: { type: 'knockback', magnitude: 3, durationMs: 0 },
        }),
      ),
    ).toBe('legendary')
  })

  test('a status can be up at most half the time, so the cooldown is at least twice its duration', () => {
    const shield = skillOf({
      skillKind: 'defence',
      shape: 'self',
      rangeTiles: 0,
      damage: 0,
      status: { type: 'shield', magnitude: 40, durationMs: 6000 },
      cooldownMs: 4000,
    })
    expect(cooldownFloorMs(shield)).toBe(12_000)
    expect(withinBudget({ ...shield, cooldownMs: 11_999 })).toBe(false)
    expect(withinBudget({ ...shield, cooldownMs: 12_000 })).toBe(true)
    expect(fitToBudget(shield)).toMatchObject({ spec: { cooldownMs: 12_000 }, adjusted: true })
  })

  test('a long silence cannot be chained back to back', () => {
    const silence = skillOf({
      skillKind: 'debuff',
      shape: 'circle',
      radiusTiles: 3,
      damage: 0,
      hits: 5,
      tickMs: 1000,
      status: { type: 'silence', magnitude: 0, durationMs: 2000 },
      cooldownMs: 4000,
    })
    expect(fitToBudget(silence).spec.cooldownMs).toBeGreaterThanOrEqual(4000)
    expect(cooldownFloorMs({ ...silence, status: { ...silence.status, durationMs: 2000 } })).toBe(
      4000,
    )
  })
})

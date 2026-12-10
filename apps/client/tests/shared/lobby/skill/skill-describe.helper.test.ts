import { describe, expect, test } from 'vitest'
import { describeSkill } from '@/shared/lobby/skill/skill-describe.helper.ts'
import { skillOf } from './skill.fixture.ts'

describe('describeSkill', () => {
  test('an attack names its shape, damage, push, cooldown and the arena cap', () => {
    expect(describeSkill(skillOf())).toEqual([
      'Ember Lance · common fire attack',
      'A bright spear of heat.',
      'Hits everyone in a line up to 6 tiles long.',
      'Deals 15 damage over 2 hits, 0.3 s apart.',
      'Pushes targets back 2 tiles.',
      'Cooldown 6 s.',
      "In the arena, one cast takes at most 40% of a player's HP.",
    ])
  })

  test('a self shield explains what it blocks and leaves out damage lines', () => {
    const lines = describeSkill(
      skillOf({
        skillKind: 'defence',
        shape: 'self',
        rangeTiles: 0,
        damage: 0,
        hits: 1,
        status: { type: 'shield', magnitude: 30, durationMs: 4000 },
      }),
    )
    expect(lines).toContain('Affects only you.')
    expect(lines).toContain('Blocks the next 30 damage for 4 s.')
    expect(lines).toContain('While it lasts you move 23% slower.')
    expect(lines.some((line) => line.startsWith('Deals'))).toBe(false)
    expect(lines.some((line) => line.startsWith('In the arena'))).toBe(false)
  })

  test('every status and shape has its own plain sentence', () => {
    const statuses = [
      ['guard', 'Takes 20% less damage for 3 s.'],
      ['haste', 'Moves 20% faster for 3 s.'],
      ['slow', 'Slows targets by 20% for 3 s.'],
      ['freeze', 'Freezes targets for 3 s.'],
      ['silence', 'Stops targets from casting skills for 3 s.'],
    ] as const
    for (const [type, text] of statuses)
      expect(
        describeSkill(skillOf({ status: { type, magnitude: 20, durationMs: 3000 } })),
      ).toContain(text)
    const haste = describeSkill(
      skillOf({ skillKind: 'buff', status: { type: 'haste', magnitude: 25, durationMs: 3000 } }),
    )
    expect(haste).toContain('While it lasts you take 25% more damage.')
    expect(haste.some((line) => line.startsWith('Deals'))).toBe(false)
    expect(
      describeSkill(
        skillOf({
          skillKind: 'debuff',
          hits: 1,
          status: { type: 'slow', magnitude: 10, durationMs: 1000 },
        }),
      ),
    ).toContain('Deals 5 damage.')
    expect(describeSkill(skillOf({ shape: 'single' }))).toContain(
      'Hits one player up to 6 tiles away.',
    )
    expect(describeSkill(skillOf({ shape: 'cone' }))).toContain(
      'Hits everyone in a cone up to 6 tiles long.',
    )
    expect(describeSkill(skillOf({ shape: 'circle', radiusTiles: 2 }))).toContain(
      'Hits everyone within 2 tiles of a point up to 6 tiles away.',
    )
  })
})

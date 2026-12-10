import { describe, expect, test } from 'vitest'
import { SKILL_VIEW, skillAim } from '@/plugins/lobby/skill/skill-view.helper.ts'
import { skillOf } from '@tests/shared/lobby/skill/skill.fixture.ts'

const open = () => true

describe('skillAim', () => {
  test('aims the impact at the full range along the cast angle', () => {
    const aim = skillAim(skillOf({ rangeTiles: 4 }), { x: 10, y: 10, a: 90 }, open)
    expect(aim.target.x).toBeCloseTo(10)
    expect(aim.target.y).toBeCloseTo(14)
    expect(aim.area).toMatchObject({ shape: 'line', angleDeg: 90, reachTiles: 4 })
  })

  test('a wall shortens the reach to where the hit stops', () => {
    const wallAt13 = (x: number) => x < 13
    const aim = skillAim(skillOf({ rangeTiles: 6 }), { x: 10, y: 5, a: 0 }, wallAt13)
    expect(aim.area?.reachTiles).toBe(2.25)
    expect(aim.target.x).toBeCloseTo(12.25)
  })

  test('the mark lasts until the last hit plus a short tail', () => {
    const aim = skillAim(skillOf({ castMs: 400, hits: 3, tickMs: 500 }), { x: 0, y: 0, a: 0 }, open)
    expect(aim.area?.durationMs).toBe(400 + 2 * 500 + SKILL_VIEW.markTailMs)
  })

  test('self skills stay on the caster and mark no area', () => {
    const buff = skillOf({ skillKind: 'buff', shape: 'self', rangeTiles: 0, damage: 0 })
    expect(skillAim(buff, { x: 3, y: 4, a: 45 }, open)).toEqual({
      target: { x: 3, y: 4 },
      area: null,
    })
  })
})

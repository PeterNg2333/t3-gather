import { describe, expect, test } from 'vitest'
import { COMBAT_TEXT, damageLabel } from '@/shared/lobby/skill/combat-text.helper.ts'
import { skillOf } from './skill.fixture.ts'

const label = (damageText: 'starburst' | 'plain' | 'crit' | 'none', dealt: number, incoming = 12) =>
  damageLabel(skillOf({ damageText, element: 'fire' }), dealt, incoming)

describe('damage text', () => {
  test('none shows nothing, and so does a skill that deals no damage', () => {
    expect(label('none', 12)).toBeNull()
    expect(label('plain', 0, 0)).toBeNull()
  })

  test('plain and starburst show the amount in the element colour', () => {
    expect(label('plain', 12)).toMatchObject({ text: '-12', color: '#ff6a2a', burst: false })
    expect(label('starburst', 12)).toMatchObject({ text: '-12', burst: true })
  })

  test('a crit is told apart by size, colour and a mark, not by colour alone', () => {
    const crit = label('crit', 12)!
    expect(crit.text).toBe('12!')
    expect(crit.color).toBe(COMBAT_TEXT.crit.color)
    expect(crit.scale).toBeGreaterThanOrEqual(COMBAT_TEXT.critScale)
  })

  test('a bigger hit is drawn larger, up to a cap', () => {
    expect(label('plain', 30)!.scale).toBeGreaterThan(label('plain', 2)!.scale)
    expect(label('plain', 500)!.scale).toBe(COMBAT_TEXT.maxScale)
  })

  test('a hit fully absorbed by a shield says Blocked in a quiet style', () => {
    expect(label('starburst', 0, 12)).toMatchObject({ text: 'Blocked', burst: false })
    expect(label('crit', 0, 12)!.scale).toBeLessThan(1)
  })
})

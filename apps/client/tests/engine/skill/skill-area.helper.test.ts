import { describe, expect, test } from 'vitest'
import { clipRange, inSkillArea } from '@/engine/skill/skill-area.helper.ts'

const origin = { x: 10, y: 10 }
const at = (x: number, y: number) => ({ x, y })
const area = (
  shape: 'single' | 'line' | 'cone' | 'circle' | 'self',
  rangeTiles = 4,
  radiusTiles = 0,
) => ({
  shape,
  rangeTiles,
  radiusTiles,
})

describe('skill areas', () => {
  test('a single target is hit along the aim ray up to the range plus the body size', () => {
    expect(inSkillArea(area('single'), origin, 0, at(14, 10))).toBe(true)
    expect(inSkillArea(area('single'), origin, 0, at(14.45, 10))).toBe(true)
    expect(inSkillArea(area('single'), origin, 0, at(14.46, 10))).toBe(false)
    expect(inSkillArea(area('single'), origin, 0, at(12, 10.45))).toBe(true)
    expect(inSkillArea(area('single'), origin, 0, at(12, 10.46))).toBe(false)
    expect(inSkillArea(area('single'), origin, 0, at(8, 10))).toBe(false)
  })

  test('a line is one tile wide plus the body and never reaches behind the caster', () => {
    expect(inSkillArea(area('line', 6), origin, 90, at(10, 16))).toBe(true)
    expect(inSkillArea(area('line', 6), origin, 90, at(10.95, 13))).toBe(true)
    expect(inSkillArea(area('line', 6), origin, 90, at(11.1, 13))).toBe(false)
    expect(inSkillArea(area('line', 6), origin, 90, at(10, 9))).toBe(false)
    expect(inSkillArea(area('line', 6), origin, 90, at(10, 17))).toBe(false)
  })

  test('a cone covers 30 degrees to each side and its range', () => {
    expect(inSkillArea(area('cone', 5), origin, 0, at(13, 10))).toBe(true)
    expect(inSkillArea(area('cone', 5), origin, 0, at(13, 11.7))).toBe(true)
    expect(inSkillArea(area('cone', 5), origin, 0, at(13, 12))).toBe(false)
    expect(inSkillArea(area('cone', 5), origin, 0, at(16, 10))).toBe(false)
    expect(inSkillArea(area('cone', 5), origin, 0, at(10, 10))).toBe(true)
    expect(inSkillArea(area('cone', 5), origin, 180, at(13, 10))).toBe(false)
  })

  test('a circle is centred at the end of the range and a radius of 0 still covers the body', () => {
    expect(inSkillArea(area('circle', 4, 2), origin, 0, at(16, 10))).toBe(true)
    expect(inSkillArea(area('circle', 4, 2), origin, 0, at(16.45, 10))).toBe(true)
    expect(inSkillArea(area('circle', 4, 2), origin, 0, at(16.46, 10))).toBe(false)
    expect(inSkillArea(area('circle', 4, 2), origin, 0, at(10, 10))).toBe(false)
    expect(inSkillArea(area('circle', 4, 0), origin, 0, at(14.4, 10))).toBe(true)
    expect(inSkillArea(area('circle', 4, 0), origin, 0, at(14.5, 10))).toBe(false)
  })

  test('a self skill never hits anyone', () => {
    expect(inSkillArea(area('self', 0), origin, 0, origin)).toBe(false)
  })

  test('walls stop the reach of aimed shapes', () => {
    const wallAt13 = (x: number) => x < 13
    expect(clipRange(origin, 0, 6, wallAt13)).toBe(2.25)
    expect(inSkillArea(area('line', 6), origin, 0, at(12, 10), wallAt13)).toBe(true)
    expect(inSkillArea(area('line', 6), origin, 0, at(15, 10), wallAt13)).toBe(false)
    expect(inSkillArea(area('cone', 6), origin, 0, at(15, 10), wallAt13)).toBe(false)
    expect(inSkillArea(area('circle', 6, 1), origin, 0, at(15, 10), wallAt13)).toBe(false)
    expect(inSkillArea(area('circle', 6, 1), origin, 0, at(12.6, 10), wallAt13)).toBe(true)
  })

  test('clipRange keeps the full range in the open and handles zero and bad input', () => {
    expect(clipRange(origin, 0, 6, () => true)).toBe(6)
    expect(clipRange(origin, 0, 0, () => false)).toBe(0)
    expect(clipRange(origin, 0, -3)).toBe(0)
  })

  test('angles wrap and non-finite points never hit', () => {
    expect(inSkillArea(area('line', 4), origin, 450, at(10, 13))).toBe(true)
    expect(inSkillArea(area('line', 4), origin, -90, at(10, 7))).toBe(true)
    expect(inSkillArea(area('line', 4), origin, 0, at(Number.NaN, 10))).toBe(false)
    expect(inSkillArea(area('circle', 4, 1), origin, 0, at(Infinity, 10))).toBe(false)
  })
})

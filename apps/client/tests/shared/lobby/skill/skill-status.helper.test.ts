import { describe, expect, test } from 'vitest'
import {
  applyStatus,
  describeBadges,
  describeStatuses,
  emptyStatuses,
  isSilenced,
  mitigate,
  speedFactor,
} from '@/shared/lobby/skill/skill-status.helper.ts'

const NOW = 10_000
const shield = { type: 'shield', magnitude: 20, durationMs: 3000 } as const

describe('skill statuses', () => {
  test('a shield absorbs damage until it is used up, then disappears', () => {
    const state = applyStatus(emptyStatuses(), shield, 'refresh', NOW)
    const first = mitigate(state, 15, NOW + 100)
    expect(first.damage).toBe(0)
    expect(first.state.shield!.amount).toBe(5)
    const second = mitigate(first.state, 15, NOW + 200)
    expect(second.damage).toBe(10)
    expect(second.state.shield).toBeNull()
  })

  test('a shield expires after its duration', () => {
    const state = applyStatus(emptyStatuses(), shield, 'refresh', NOW)
    expect(mitigate(state, 10, NOW + 3000).damage).toBe(10)
  })

  test('guard reduces damage by a percentage and applies before the shield', () => {
    const guarded = applyStatus(
      applyStatus(
        emptyStatuses(),
        { type: 'guard', magnitude: 50, durationMs: 2000 },
        'refresh',
        NOW,
      ),
      { type: 'shield', magnitude: 3, durationMs: 2000 },
      'refresh',
      NOW,
    )
    expect(mitigate(guarded, 20, NOW).damage).toBe(7)
  })

  test('damage is never negative and zero damage stays zero', () => {
    expect(mitigate(emptyStatuses(), -5, NOW).damage).toBe(0)
    expect(mitigate(emptyStatuses(), 0, NOW).damage).toBe(0)
  })

  test('haste and slow change the speed, and the factor stays in range', () => {
    const fast = applyStatus(
      emptyStatuses(),
      { type: 'haste', magnitude: 30, durationMs: 2000 },
      'refresh',
      NOW,
    )
    expect(speedFactor(fast, NOW)).toBe(1.3)
    const both = applyStatus(
      fast,
      { type: 'slow', magnitude: 40, durationMs: 2000 },
      'refresh',
      NOW,
    )
    expect(speedFactor(both, NOW)).toBeCloseTo(0.9)
    expect(speedFactor(both, NOW + 2000)).toBe(1)
    const crawl = applyStatus(
      emptyStatuses(),
      { type: 'slow', magnitude: 40, durationMs: 2000 },
      'refresh',
      NOW,
    )
    expect(speedFactor(crawl, NOW)).toBe(0.6)
  })

  test('a guard slows its owner by the same amount, and a broken shield frees them', () => {
    const guarded = applyStatus(
      emptyStatuses(),
      { type: 'guard', magnitude: 30, durationMs: 2000 },
      'refresh',
      NOW,
    )
    expect(speedFactor(guarded, NOW)).toBeCloseTo(0.7)
    expect(speedFactor(guarded, NOW + 2000)).toBe(1)
    const shielded = applyStatus(emptyStatuses(), shield, 'refresh', NOW)
    expect(speedFactor(shielded, NOW)).toBeCloseTo(0.85)
    const broken = mitigate(shielded, 50, NOW).state
    expect(speedFactor(broken, NOW)).toBe(1)
  })

  test('haste makes every hit land harder while it lasts', () => {
    const fast = applyStatus(
      emptyStatuses(),
      { type: 'haste', magnitude: 50, durationMs: 2000 },
      'refresh',
      NOW,
    )
    expect(mitigate(fast, 10, NOW).damage).toBe(15)
    expect(mitigate(fast, 10, NOW + 2000).damage).toBe(10)
  })

  test('refresh restarts the timer and ignore keeps the active status', () => {
    const first = applyStatus(emptyStatuses(), shield, 'refresh', NOW)
    const refreshed = applyStatus(first, { ...shield, magnitude: 30 }, 'refresh', NOW + 1000)
    expect(refreshed.shield).toEqual({ amount: 30, until: NOW + 4000 })
    const ignored = applyStatus(first, { ...shield, magnitude: 30 }, 'ignore', NOW + 1000)
    expect(ignored.shield).toEqual({ amount: 20, until: NOW + 3000 })
    const afterEnd = applyStatus(first, { ...shield, magnitude: 30 }, 'ignore', NOW + 3000)
    expect(afterEnd.shield!.amount).toBe(30)
  })

  test('silence blocks casting only while it lasts', () => {
    const state = applyStatus(
      emptyStatuses(),
      { type: 'silence', magnitude: 0, durationMs: 1500 },
      'refresh',
      NOW,
    )
    expect(isSilenced(state, NOW + 1499)).toBe(true)
    expect(isSilenced(state, NOW + 1500)).toBe(false)
  })

  test('none, knockback and freeze are handled by the caller and change nothing here', () => {
    for (const status of [
      { type: 'none', magnitude: 0, durationMs: 0 },
      { type: 'knockback', magnitude: 2, durationMs: 0 },
      { type: 'freeze', magnitude: 0, durationMs: 1000 },
    ] as const)
      expect(applyStatus(emptyStatuses(), status, 'refresh', NOW)).toEqual(emptyStatuses())
  })

  test('labels list only the active statuses', () => {
    let state = applyStatus(emptyStatuses(), shield, 'refresh', NOW)
    state = applyStatus(state, { type: 'slow', magnitude: 25, durationMs: 1000 }, 'refresh', NOW)
    state = applyStatus(state, { type: 'silence', magnitude: 0, durationMs: 1000 }, 'refresh', NOW)
    expect(describeStatuses(state, NOW)).toEqual([
      'Shield 20',
      'Slow -25%',
      'Heavy -15%',
      'Silenced',
    ])
    expect(describeStatuses(state, NOW + 1000)).toEqual(['Shield 20', 'Heavy -15%'])
    expect(describeStatuses(emptyStatuses(), NOW)).toEqual([])
  })

  test('badges carry the polarity, the skill icon and the time left for every active status', () => {
    let state = applyStatus(emptyStatuses(), shield, 'refresh', NOW, 'snowflakes')
    state = applyStatus(
      state,
      { type: 'slow', magnitude: 20, durationMs: 2000 },
      'refresh',
      NOW,
      'flames',
    )
    state = applyStatus(state, { type: 'silence', magnitude: 0, durationMs: 1000 }, 'refresh', NOW)
    const badges = describeBadges(state, NOW + 500, {
      until: NOW + 1000,
      total: 1500,
      icon: 'stars',
    })
    expect(badges.map((badge) => [badge.type, badge.polarity, badge.icon])).toEqual([
      ['shield', 'buff', 'snowflakes'],
      ['slow', 'debuff', 'flames'],
      ['silence', 'debuff', 'none'],
      ['freeze', 'debuff', 'stars'],
    ])
    expect(badges[0]).toMatchObject({ remainingMs: 2500, totalMs: 3000 })
    expect(badges[3]).toMatchObject({ remainingMs: 500, totalMs: 1500 })
  })

  test('expired statuses leave no badge', () => {
    const state = applyStatus(emptyStatuses(), shield, 'refresh', NOW)
    expect(describeBadges(state, NOW + 3000)).toEqual([])
    expect(
      describeBadges(emptyStatuses(), NOW, { until: NOW - 1, total: 100, icon: 'none' }),
    ).toEqual([])
  })
})

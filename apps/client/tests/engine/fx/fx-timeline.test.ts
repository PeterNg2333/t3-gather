import { describe, expect, test } from 'vitest'
import {
  admit,
  createFxBudget,
  effectEndMs,
  release,
  scaledCount,
  viewportFactor,
  type FxSlots,
} from '@/engine/fx/fx-timeline.helper.ts'
import { FX_RUNTIME } from '@/shared/lobby/fx/fx.constants.ts'
import type { EffectSpec } from '@/shared/lobby/fx/fx.types.ts'

describe('createFxBudget', () => {
  test('grants up to the per-effect limits and then nothing', () => {
    const budget = createFxBudget()
    expect(budget.take('sprites', 20)).toBe(20)
    expect(budget.take('sprites', 20)).toBe(FX_RUNTIME.maxSpritesPerEffect - 20)
    expect(budget.take('sprites', 1)).toBe(0)
    expect(budget.used('sprites')).toBe(FX_RUNTIME.maxSpritesPerEffect)
    expect(budget.take('particles', FX_RUNTIME.maxParticlesPerEffect + 500)).toBe(
      FX_RUNTIME.maxParticlesPerEffect,
    )
    expect(budget.take('emitters', 99)).toBe(FX_RUNTIME.maxEmittersPerEffect)
  })

  test('treats zero, negative, and fractional requests safely', () => {
    const budget = createFxBudget()
    expect(budget.take('sprites', 0)).toBe(0)
    expect(budget.take('sprites', -5)).toBe(0)
    expect(budget.take('sprites', 2.9)).toBe(2)
    expect(budget.used('sprites')).toBe(2)
  })
})

describe('viewport scaling', () => {
  test('is 1 at the reference size and bottoms out at the compact minimum', () => {
    expect(viewportFactor(1280, 720)).toBe(1)
    expect(viewportFactor(2560, 1440)).toBe(1)
    expect(viewportFactor(390, 320)).toBe(FX_RUNTIME.minViewportFactor)
    expect(viewportFactor(0, 0)).toBe(FX_RUNTIME.minViewportFactor)
    expect(viewportFactor(-5, 100)).toBe(FX_RUNTIME.minViewportFactor)
  })

  test('scaledCount never drops below one', () => {
    expect(scaledCount(24, 1)).toBe(24)
    expect(scaledCount(24, 0.4)).toBe(10)
    expect(scaledCount(1, 0.4)).toBe(1)
    expect(scaledCount(10, 0)).toBe(4)
  })
})

describe('concurrency slots', () => {
  test('starts up to the limit, queues extras, and drops the oldest queued', () => {
    const slots: FxSlots<number> = { running: 0, queued: [] }
    const results = [1, 2, 3, 4, 5, 6, 7, 8].map((item) => admit(slots, item))
    expect(results.filter((result) => result === 'start')).toHaveLength(
      FX_RUNTIME.maxConcurrentEffects,
    )
    expect(slots.running).toBe(FX_RUNTIME.maxConcurrentEffects)
    expect(slots.queued).toEqual([6, 7, 8])
  })

  test('release hands the next queued item a slot and never goes below zero', () => {
    const slots: FxSlots<string> = { running: 0, queued: [] }
    expect(release(slots)).toBeNull()
    expect(slots.running).toBe(0)
    for (const item of ['a', 'b', 'c', 'd']) admit(slots, item)
    expect(release(slots)).toBe('d')
    expect(slots.running).toBe(FX_RUNTIME.maxConcurrentEffects)
    expect(release(slots)).toBeNull()
    expect(slots.running).toBe(FX_RUNTIME.maxConcurrentEffects - 1)
  })
})

test('effectEndMs adds the cleanup grace period', () => {
  expect(effectEndMs({ durationMs: 10_000 } as EffectSpec)).toBe(10_000 + FX_RUNTIME.endGraceMs)
})

describe('global particle cap', () => {
  test('effects sharing a load cannot exceed the global particle cap and release is exact', () => {
    const shared = { particles: 0 }
    const budgets = Array.from({ length: 5 }, () => createFxBudget(shared))
    const granted = budgets.map((budget) =>
      budget.take('particles', FX_RUNTIME.maxParticlesPerEffect),
    )
    expect(granted.reduce((sum, value) => sum + value, 0)).toBe(FX_RUNTIME.maxParticlesGlobal)
    expect(shared.particles).toBe(FX_RUNTIME.maxParticlesGlobal)
    expect(budgets[4]!.take('particles', 10)).toBe(0)
  })
})

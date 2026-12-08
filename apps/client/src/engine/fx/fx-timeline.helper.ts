import { clamp } from '@/shared/helpers/index.ts'
import { FX_RUNTIME } from '@/shared/lobby/fx/fx.constants.ts'
import type { EffectSpec } from '@/shared/lobby/fx/fx.types.ts'

type BudgetKind = 'particles' | 'sprites' | 'emitters'

interface FxBudget {
  take(kind: BudgetKind, wanted: number): number
  used(kind: BudgetKind): number
}

const BUDGET_LIMITS: Record<BudgetKind, number> = {
  particles: FX_RUNTIME.maxParticlesPerEffect,
  sprites: FX_RUNTIME.maxSpritesPerEffect,
  emitters: FX_RUNTIME.maxEmittersPerEffect,
}

interface FxSharedLoad {
  particles: number
}

const createFxBudget = (shared?: FxSharedLoad): FxBudget => {
  const spent: Record<BudgetKind, number> = { particles: 0, sprites: 0, emitters: 0 }
  return {
    take: (kind, wanted) => {
      const room =
        kind === 'particles' && shared
          ? Math.min(
              BUDGET_LIMITS.particles - spent.particles,
              FX_RUNTIME.maxParticlesGlobal - shared.particles,
            )
          : BUDGET_LIMITS[kind] - spent[kind]
      const granted = clamp(Math.floor(wanted), 0, Math.max(0, room))
      spent[kind] += granted
      if (kind === 'particles' && shared) shared.particles += granted
      return granted
    },
    used: (kind) => spent[kind],
  }
}

const viewportFactor = (width: number, height: number): number =>
  clamp(
    (Math.max(0, width) * Math.max(0, height)) / FX_RUNTIME.referenceViewportArea,
    FX_RUNTIME.minViewportFactor,
    1,
  )

const scaledCount = (count: number, factor: number): number =>
  Math.max(1, Math.round(count * clamp(factor, FX_RUNTIME.minViewportFactor, 1)))

const effectEndMs = (spec: EffectSpec): number => spec.durationMs + FX_RUNTIME.endGraceMs

interface FxSlots<TItem> {
  running: number
  queued: TItem[]
}

const admit = <TItem>(slots: FxSlots<TItem>, item: TItem): 'start' | 'queued' => {
  if (slots.running < FX_RUNTIME.maxConcurrentEffects) {
    slots.running += 1
    return 'start'
  }
  slots.queued.push(item)
  if (slots.queued.length > FX_RUNTIME.maxQueuedEffects) slots.queued.shift()
  return 'queued'
}

const release = <TItem>(slots: FxSlots<TItem>): TItem | null => {
  slots.running = Math.max(0, slots.running - 1)
  const next = slots.queued.shift() ?? null
  if (next) slots.running += 1
  return next
}

export { admit, createFxBudget, effectEndMs, release, scaledCount, viewportFactor }
export type { BudgetKind, FxBudget, FxSharedLoad, FxSlots }

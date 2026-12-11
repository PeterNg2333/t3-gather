import { useState, type RefObject } from 'react'
import type { pastureHazards } from '../model/pasture.helper.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import type { FarmAction } from '../model/types.ts'
import { FARM_CANVAS } from '../scene/canvas-layout.helper.ts'
import { mosquitoPresentation, poopPresentation } from '../scene/farm-world.helper.ts'
import { pastureHazardSlots } from '../scene/pasture-feedback.helper.ts'
import type { WorldPoint } from '../scene/production-layout.catalog.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'

type HazardAction = 'swat-mosquito' | 'sweep-poop'
type CollectAction = Extract<
  FarmAction,
  { type: 'collect-pasture' | 'collect-all-pasture' | 'harvest-animal' }
>
interface PastureEffect {
  key: number
  type: HazardAction | CollectAction['type']
  points: readonly WorldPoint[]
  hazardIndex?: number
  hazardCount?: number
  hazardSlots?: readonly number[]
  previousNotice: FarmOverlayModel['notice']
  clearedAt: number
}
interface PastureEffectsInput {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  hazards: ReturnType<typeof pastureHazards>
  busy: boolean
  root: RefObject<HTMLDivElement | null>
}

const isCollectAction = (action: FarmAction): action is CollectAction =>
  action.type === 'collect-pasture' ||
  action.type === 'harvest-animal' ||
  action.type === 'collect-all-pasture'

const worldPointOf = (
  root: HTMLElement | null,
  element: HTMLElement | null,
  fallback: WorldPoint,
): WorldPoint => {
  const bounds = element?.getBoundingClientRect()
  const world = root?.getBoundingClientRect()
  if (!bounds || !world || world.width <= 0) return fallback
  return {
    x: ((bounds.left + bounds.width / 2 - world.left) * FARM_CANVAS.width) / world.width,
    y: ((bounds.top + bounds.height / 2 - world.top) * FARM_CANVAS.height) / world.height,
  }
}

const usePastureEffects = ({ overlay, stock, hazards, busy, root }: PastureEffectsInput) => {
  const [effect, setEffect] = useState<PastureEffect | null>(null)
  const clearedAtOf = (type: PastureEffect['type']) =>
    type === 'sweep-poop' ? stock.poopClearedAt : stock.mosquitoClearedAt
  const unresolved =
    effect !== null &&
    effect.previousNotice === overlay.notice &&
    effect.clearedAt === clearedAtOf(effect.type)
  const pending = unresolved && (effect.type === 'sweep-poop' || effect.type === 'swat-mosquito')
  const failed = (type: HazardAction) =>
    effect?.type === type &&
    effect.previousNotice !== overlay.notice &&
    overlay.notice?.result?.tone === 'error'
  const slots = (type: HazardAction, count: number) =>
    pastureHazardSlots(
      count,
      effect?.type === type && effect.hazardIndex !== undefined
        ? {
            countBefore: effect.hazardCount ?? count,
            slotsBefore: effect.hazardSlots ?? [],
            slot: effect.hazardIndex,
          }
        : undefined,
      pending && effect?.type === type,
      failed(type),
    )
  const clearing = (type: HazardAction, index: number) =>
    pending && effect?.type === type && effect.hazardIndex === index
  const dispatch = (action: FarmAction, fallback: WorldPoint): void => {
    if (isCollectAction(action)) {
      const animals = stock.animals.filter((animal) =>
        action.type === 'collect-all-pasture'
          ? animal.readyBatches > 0
          : animal.id === action.animalId,
      )
      setEffect({
        key: (effect?.key ?? 0) + 1,
        type: action.type,
        previousNotice: overlay.notice,
        clearedAt: 0,
        points: animals.map((animal) =>
          worldPointOf(
            root.current,
            root.current?.querySelector<HTMLElement>(`[data-animal-id="${animal.id}"]`) ?? null,
            fallback,
          ),
        ),
      })
    }
    overlay.dispatch(action)
  }
  const clearHazard = (type: HazardAction, index?: number, element?: HTMLElement): void => {
    if (busy || pending) return
    const count = type === 'sweep-poop' ? hazards.poop : hazards.mosquitoes
    const slotsBefore = slots(type, count)
    const hazardIndex = index ?? slotsBefore.at(-1) ?? 0
    const fallback =
      type === 'sweep-poop' ? poopPresentation(hazardIndex) : mosquitoPresentation(hazardIndex)
    const kind = type === 'sweep-poop' ? 'poop' : 'mosquito'
    const target =
      element ??
      root.current?.querySelector<HTMLElement>(
        `[data-hazard="${kind}"][data-hazard-index="${hazardIndex}"]`,
      ) ??
      null
    setEffect({
      key: (effect?.key ?? 0) + 1,
      type,
      hazardIndex,
      hazardCount: count,
      hazardSlots: slotsBefore,
      previousNotice: overlay.notice,
      clearedAt: clearedAtOf(type),
      points: [worldPointOf(root.current, target, fallback)],
    })
    overlay.dispatch({ type, ownerId: overlay.snapshot.ownerId })
  }
  return { effect, pending, slots, clearing, dispatch, clearHazard }
}

type PastureEffects = ReturnType<typeof usePastureEffects>

export { usePastureEffects }
export type { PastureEffect, PastureEffects, HazardAction }

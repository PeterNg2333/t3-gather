import { useMemo, useSyncExternalStore } from 'react'
import type { pastureHazards } from '../model/pasture.helper.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import type { FarmAction } from '../model/types.ts'
import { pastureHazardSlots } from '../scene/pasture-feedback.helper.ts'
import type { WorldPoint } from '../scene/production-layout.catalog.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import {
  clearedAtForHazard,
  collectOriginsInWorld,
  hazardAssetFor,
  hazardCountFor,
  hazardElementInWorld,
  hazardFallbackPoint,
  isCollectAction,
  worldPointOf,
  type HazardAction,
} from './pasture-effect.helper.ts'
import { createPastureEffectStore, type PastureEffect } from './pasture-effect.store.ts'

interface PastureEffectsInput {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  hazards: ReturnType<typeof pastureHazards>
  busy: boolean
  getWorld(): HTMLDivElement | null
}

const usePastureEffects = ({ overlay, stock, hazards, busy, getWorld }: PastureEffectsInput) => {
  const controller = useMemo(() => createPastureEffectStore(overlay.channel), [overlay.channel])
  const { selected, effect, hazard } = useSyncExternalStore(
    controller.subscribe,
    controller.getState,
    controller.getState,
  )

  const unchanged = hazard !== null && hazard.clearedAt === clearedAtForHazard(stock, hazard.type)
  const pending = unchanged && busy

  const slots = (type: HazardAction, count: number) =>
    pastureHazardSlots(
      count,
      hazard?.type === type ? hazard : undefined,
      pending && hazard?.type === type,
      unchanged && !busy && hazard?.type === type,
    )

  const clearing = (type: HazardAction, index: number) =>
    pending && hazard?.type === type && hazard.slot === index

  const dispatch = (action: FarmAction, fallback: WorldPoint): void => {
    if (busy) return
    if (isCollectAction(action)) {
      const origins = collectOriginsInWorld(getWorld(), action, fallback)
      controller.beginCollection({ action, origins, fallback })
    }
    overlay.dispatch(action)
  }

  const clearHazard = (type: HazardAction, index?: number, element?: HTMLElement): void => {
    if (busy || pending) return
    const world = getWorld()
    const count = hazardCountFor(hazards, type)
    const slotsBefore = slots(type, count)
    const hazardIndex = index ?? slotsBefore.at(-1) ?? 0
    const fallback = hazardFallbackPoint(type, hazardIndex)
    const target = hazardElementInWorld(world, type, hazardIndex, element)
    controller.showHazardEffect(
      {
        type,
        slot: hazardIndex,
        countBefore: count,
        slotsBefore,
        clearedAt: clearedAtForHazard(stock, type),
      },
      { ...worldPointOf(world, target, fallback), asset: hazardAssetFor(type) },
    )
    overlay.dispatch({ type, ownerId: overlay.snapshot.ownerId })
  }

  return {
    selected,
    select: controller.select,
    effect,
    finish: controller.finish,
    pending,
    slots,
    clearing,
    dispatch,
    clearHazard,
  }
}

type PastureEffects = ReturnType<typeof usePastureEffects>

export { usePastureEffects }
export type { PastureEffect, PastureEffects, HazardAction }

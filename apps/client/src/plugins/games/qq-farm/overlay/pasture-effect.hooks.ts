import { useEffect, useRef, useState, type RefObject } from 'react'
import type { FarmAssetKey } from '../assets.manifest.ts'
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
  { type: 'collect-pasture' | 'collect-all-pasture' | 'harvest-animal' | 'steal-pasture' }
>
interface PastureEffect {
  key: number
  type: HazardAction | CollectAction['type']
  points: readonly (WorldPoint & { asset: FarmAssetKey; quantity?: number })[]
}
interface HazardSelection {
  type: HazardAction
  slot: number
  countBefore: number
  slotsBefore: readonly number[]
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
  action.type === 'steal-pasture' ||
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
  const [hazard, setHazard] = useState<HazardSelection | null>(null)
  const sequence = useRef(0)
  const collection = useRef<{
    action: CollectAction
    origins: Map<string, WorldPoint>
    fallback: WorldPoint
  } | null>(null)
  useEffect(
    () =>
      overlay.channel.on('farm:feedback', ({ action, result }) => {
        const request = collection.current
        if (!request || request.action !== action) return
        collection.current = null
        if (!result.pastureRewards?.length || document.hidden) return
        setEffect({
          key: ++sequence.current,
          type: request.action.type,
          points: result.pastureRewards.map(({ animalId, product, quantity }) => ({
            ...(request.origins.get(animalId) ?? request.fallback),
            asset: product === 'coin' ? 'coin' : `byproduct-${product}`,
            quantity,
          })),
        })
      }),
    [overlay.channel],
  )
  useEffect(() => {
    if (!effect) return
    const discard = () => setEffect((current) => (current === effect ? null : current))
    const timer = window.setTimeout(discard, 1500)
    document.addEventListener('visibilitychange', discard)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', discard)
    }
  }, [effect])
  const clearedAtOf = (type: PastureEffect['type']) =>
    type === 'sweep-poop' ? stock.poopClearedAt : stock.mosquitoClearedAt
  const unchanged = hazard !== null && hazard.clearedAt === clearedAtOf(hazard.type)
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
      const origins = new Map<string, WorldPoint>()
      for (const node of root.current?.querySelectorAll<HTMLElement>('[data-animal-id]') ?? []) {
        const id = node.dataset.animalId
        if (id && (action.type === 'collect-all-pasture' || id === action.animalId))
          origins.set(id, worldPointOf(root.current, node, fallback))
      }
      collection.current = { action, origins, fallback }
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
    setHazard({
      type,
      slot: hazardIndex,
      countBefore: count,
      slotsBefore,
      clearedAt: clearedAtOf(type),
    })
    const asset = type === 'sweep-poop' ? 'tool-broom' : 'tool-swatter'
    setEffect({
      key: ++sequence.current,
      type,
      points: [{ ...worldPointOf(root.current, target, fallback), asset }],
    })
    overlay.dispatch({ type, ownerId: overlay.snapshot.ownerId })
  }
  const finish = (key: number) => setEffect((current) => (current?.key === key ? null : current))
  return { effect, finish, pending, slots, clearing, dispatch, clearHazard }
}

type PastureEffects = ReturnType<typeof usePastureEffects>

export { usePastureEffects }
export type { PastureEffect, PastureEffects, HazardAction }

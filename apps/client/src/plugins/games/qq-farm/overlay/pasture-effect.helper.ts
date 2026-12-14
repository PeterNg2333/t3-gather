import type { FarmAssetKey } from '@/plugins/games/qq-farm/assets.manifest.ts'
import type { pastureHazards } from '@/plugins/games/qq-farm/model/pasture.helper.ts'
import type { ReadyProduction } from '@/plugins/games/qq-farm/model/production.helper.ts'
import type { FarmAction } from '@/plugins/games/qq-farm/model/types.ts'
import { FARM_CANVAS } from '@/plugins/games/qq-farm/scene/canvas-layout.helper.ts'
import {
  mosquitoPresentation,
  poopPresentation,
} from '@/plugins/games/qq-farm/scene/farm-world.helper.ts'
import type { WorldPoint } from '@/plugins/games/qq-farm/scene/production-layout.catalog.ts'

type HazardAction = 'swat-mosquito' | 'sweep-poop'
type CollectAction = Extract<
  FarmAction,
  { type: 'collect-pasture' | 'collect-all-pasture' | 'harvest-animal' | 'steal-pasture' }
>

const isCollectAction = (action: FarmAction): action is CollectAction =>
  action.type === 'collect-pasture' ||
  action.type === 'steal-pasture' ||
  action.type === 'harvest-animal' ||
  action.type === 'collect-all-pasture'

const worldPointOf = (
  world: HTMLElement | null,
  element: HTMLElement | null,
  fallback: WorldPoint,
): WorldPoint => {
  const bounds = element?.getBoundingClientRect()
  const rootBounds = world?.getBoundingClientRect()
  if (!bounds || !rootBounds || rootBounds.width <= 0) return fallback
  return {
    x: ((bounds.left + bounds.width / 2 - rootBounds.left) * FARM_CANVAS.width) / rootBounds.width,
    y: ((bounds.top + bounds.height / 2 - rootBounds.top) * FARM_CANVAS.height) / rootBounds.height,
  }
}

const collectOriginsInWorld = (
  world: HTMLElement | null,
  action: CollectAction,
  fallback: WorldPoint,
): Map<string, WorldPoint> => {
  const origins = new Map<string, WorldPoint>()
  if (!world) return origins
  for (const node of world.querySelectorAll<HTMLElement>('[data-animal-id]')) {
    const id = node.dataset.animalId
    if (!id) continue
    if (action.type === 'collect-all-pasture' || id === action.animalId) {
      origins.set(id, worldPointOf(world, node, fallback))
    }
  }
  return origins
}

const clearedAtForHazard = (stock: ReadyProduction, type: HazardAction): number =>
  type === 'sweep-poop' ? stock.poopClearedAt : stock.mosquitoClearedAt

const hazardCountFor = (hazards: ReturnType<typeof pastureHazards>, type: HazardAction): number =>
  type === 'sweep-poop' ? hazards.poop : hazards.mosquitoes

const hazardAssetFor = (type: HazardAction): FarmAssetKey =>
  type === 'sweep-poop' ? 'tool-broom' : 'tool-swatter'

const hazardFallbackPoint = (type: HazardAction, index: number): WorldPoint =>
  type === 'sweep-poop' ? poopPresentation(index) : mosquitoPresentation(index)

const hazardElementInWorld = (
  world: HTMLElement | null,
  type: HazardAction,
  index: number,
  explicit?: HTMLElement,
): HTMLElement | null => {
  if (explicit) return explicit
  if (!world) return null
  const kind = type === 'sweep-poop' ? 'poop' : 'mosquito'
  return world.querySelector<HTMLElement>(`[data-hazard="${kind}"][data-hazard-index="${index}"]`)
}

export {
  clearedAtForHazard,
  collectOriginsInWorld,
  hazardAssetFor,
  hazardCountFor,
  hazardElementInWorld,
  hazardFallbackPoint,
  isCollectAction,
  worldPointOf,
}
export type { CollectAction, HazardAction }

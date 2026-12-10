import type { FarmTextKey } from '../model/locale.helper.ts'
import type { Enclosure, PastureAnimalSlot } from '../model/types.ts'
import { FARM_CANVAS } from '../scene/canvas-layout.helper.ts'
import type { WorldPoint } from '../scene/production-layout.helper.ts'

type PastureSelection =
  | { kind: 'animal'; id: string; point: WorldPoint }
  | { kind: 'cat' | 'fodder' | 'stock' | 'shop' }
  | { kind: 'enclosure'; enclosure: Enclosure }

const pastureSelectionTitle = (
  selected: PastureSelection,
  animal: PastureAnimalSlot | undefined,
): FarmTextKey => {
  switch (selected.kind) {
    case 'animal':
      return animal?.species ?? 'animalShop'
    case 'enclosure':
      return selected.enclosure
    case 'cat':
      return 'catCare'
    case 'fodder':
      return 'addFodder'
    case 'stock':
      return 'animalStock'
    default:
      return 'animalShop'
  }
}
const pastureSelectionPoint = (selected: PastureSelection): WorldPoint => {
  if (selected.kind === 'animal') return selected.point
  if (selected.kind === 'cat') return { x: 1040, y: 520 }
  if (selected.kind === 'fodder') return { x: 570, y: 490 }
  return { x: 640, y: 320 }
}
const pastureSelectionKey = (selected: PastureSelection): string => {
  if (selected.kind === 'animal') return selected.id
  if (selected.kind === 'enclosure') return selected.enclosure
  return selected.kind
}
const animalSelectionPoint = (button: HTMLButtonElement, anchor: WorldPoint): WorldPoint => {
  const bounds = button.getBoundingClientRect()
  const world = button.closest('.farm-production-world')?.getBoundingClientRect()
  if (!world || world.width <= 0) return anchor
  return {
    x: ((bounds.left + bounds.width / 2 - world.left) * FARM_CANVAS.width) / world.width,
    y: ((bounds.bottom - world.top) * FARM_CANVAS.height) / world.height,
  }
}

export { pastureSelectionTitle, pastureSelectionPoint, pastureSelectionKey, animalSelectionPoint }
export type { PastureSelection }

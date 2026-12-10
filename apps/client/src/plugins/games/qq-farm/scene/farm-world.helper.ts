import type { AnimalId, DecorationId } from '../model/types.ts'
import type { WorldPoint } from './production-layout.helper.ts'
import { MOSQUITO_ANCHORS } from './pasture-hazards.catalog.ts'

const ANIMAL_VISUAL_SIZES: Readonly<Record<AnimalId, number>> = {
  chicken: 58,
  rabbit: 54,
  duck: 62,
  goose: 76,
  peacock: 92,
  swan: 82,
  cow: 110,
  sheep: 88,
  pig: 84,
  goat: 92,
  alpaca: 104,
  deer: 106,
}

const motionSeed = (id: string): number =>
  Array.from(id).reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 997, 7)

const animalPresentation = (species: AnimalId, id: string, point: WorldPoint) => {
  const seed = motionSeed(id)
  const depth = Math.max(0, Math.min(1, (point.y - 350) / 180))
  const size = Math.round(ANIMAL_VISUAL_SIZES[species] * (0.94 + depth * 0.06))
  return {
    size,
    travelX: (seed % 2 === 0 ? 1 : -1) * (40 + (seed % 7)),
    travelY: -Math.min(20 + (seed % 7), Math.max(0, point.y - size - 272)),
    direction: seed % 2 === 0 ? 1 : -1,
    duration: 12 + (seed % 5),
    delay: -(seed % 160) / 10,
  }
}

const mosquitoPresentation = (index: number) => {
  const anchors = MOSQUITO_ANCHORS
  const slot = Math.max(0, Math.min(anchors.length - 1, Math.floor(index)))
  const seed = motionSeed(`mosquito-${slot}`)
  return {
    ...anchors[slot],
    travelX: 36 + (seed % 9),
    travelY: 10 + (seed % 5),
    duration: 4 + (seed % 6) / 4,
    delay: -(seed % 50) / 10,
  }
}

interface DecorationPlacement extends WorldPoint {
  width: number
  height: number
}

const DECORATION_WORLD_LAYOUT: Readonly<Record<DecorationId, DecorationPlacement>> = {
  'stone-fence': { x: 425, y: 645, width: 260, height: 110 },
  windmill: { x: 710, y: 225, width: 240, height: 220 },
  'flower-arch': { x: 580, y: 205, width: 180, height: 180 },
  gazebo: { x: 465, y: 190, width: 200, height: 180 },
  'wooden-cottage': { x: 210, y: 205, width: 260, height: 200 },
  'golden-fountain': { x: 1080, y: 465, width: 180, height: 160 },
}

export { ANIMAL_VISUAL_SIZES, animalPresentation, mosquitoPresentation, DECORATION_WORLD_LAYOUT }

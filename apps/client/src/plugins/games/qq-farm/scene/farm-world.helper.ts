import type { AnimalId, DecorationId } from '../model/types.ts'
import { PASTURE_FLOOR, type WorldPoint } from './production-layout.helper.ts'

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
  penguin: 64,
  turkey: 76,
  squirrel: 54,
  flamingo: 92,
  horse: 116,
  elephant: 128,
}

const motionSeed = (id: string): number =>
  Array.from(id).reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 997, 7)

const animalPresentation = (species: AnimalId, id: string, point: WorldPoint) => {
  const seed = motionSeed(id)
  const depth = Math.max(0, Math.min(1, (point.y - 350) / 180))
  const size = Math.round(ANIMAL_VISUAL_SIZES[species] * (0.94 + depth * 0.06))
  return {
    species,
    seed,
    anchorX: point.x,
    anchorY: point.y,
    size,
    travelX:
      (seed % 2 === 0 ? 1 : -1) *
      Math.max(
        0,
        Math.min(
          90 + (seed % 41),
          point.x - size / 2 - PASTURE_FLOOR.left,
          PASTURE_FLOOR.right - point.x - size / 2,
        ),
      ),
    travelY: -Math.min(32 + (seed % 19), Math.max(0, point.y - size - PASTURE_FLOOR.top)),
    direction: seed % 2 === 0 ? 1 : -1,
    duration: 20 + (seed % 7),
    delay: -(seed % 160) / 10,
  }
}

const mosquitoPresentation = (index: number) => {
  const anchors = [
    { x: 400, y: 360 },
    { x: 830, y: 400 },
    { x: 610, y: 460 },
  ]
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
const poopPresentation = (index: number): WorldPoint =>
  [
    { x: 330, y: 475 },
    { x: 700, y: 435 },
    { x: 1010, y: 490 },
  ][Math.max(0, Math.min(2, Math.floor(index)))]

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

export {
  ANIMAL_VISUAL_SIZES,
  animalPresentation,
  mosquitoPresentation,
  poopPresentation,
  DECORATION_WORLD_LAYOUT,
}

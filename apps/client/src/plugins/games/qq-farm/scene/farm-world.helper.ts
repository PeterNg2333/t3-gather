import type { AnimalId, DecorationId } from '../model/types.ts'
import { ANIMAL_VISUAL_SIZES } from './animal-sprites.catalog.ts'
import { MOSQUITO_ANCHORS, POOP_ANCHORS } from './pasture-hazards.catalog.ts'
import { PASTURE_FLOOR, type WorldPoint } from './production-layout.catalog.ts'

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
          120 + (seed % 65),
          point.x - size / 2 - PASTURE_FLOOR.left,
          PASTURE_FLOOR.right - point.x - size / 2,
        ),
      ),
    travelY: -Math.min(48 + (seed % 29), Math.max(0, point.y - size - PASTURE_FLOOR.top)),
    direction: seed % 2 === 0 ? 1 : -1,
    duration: 14 + (seed % 7),
    delay: -((seed * 53) % 150) / 10,
  }
}

const mosquitoPresentation = (index: number, lift = 0, span = 1) => {
  const slot = Math.max(0, Math.min(MOSQUITO_ANCHORS.length - 1, Math.floor(index)))
  const anchor = MOSQUITO_ANCHORS[slot]
  const seed = motionSeed(`mosquito-${slot}`)
  return {
    x: 640 + (anchor.x - 640) * span,
    y: Math.max(201, anchor.y - lift * 0.7),
    travelX: 36 + (seed % 9),
    travelY: lift > 90 ? 4 : 10 + (seed % 5),
    duration: 4 + (seed % 6) / 4,
    delay: -(seed % 50) / 10,
  }
}
const poopPresentation = (index: number, lift = 0, span = 1): WorldPoint => {
  const anchor = POOP_ANCHORS[Math.max(0, Math.min(POOP_ANCHORS.length - 1, Math.floor(index)))]
  return { x: 640 + (anchor.x - 640) * span, y: anchor.y - lift * 0.82 }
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
  'sakura-pavilion': { x: 1070, y: 260, width: 200, height: 180 },
  'amethyst-greenhouse': { x: 155, y: 385, width: 210, height: 180 },
  'sky-observatory': { x: 955, y: 200, width: 190, height: 190 },
  'celestial-arch': { x: 830, y: 205, width: 190, height: 180 },
}

export { animalPresentation, mosquitoPresentation, poopPresentation, DECORATION_WORLD_LAYOUT }

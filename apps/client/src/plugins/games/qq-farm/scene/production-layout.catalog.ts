import type { Enclosure } from '../model/types.ts'

interface WorldPoint {
  x: number
  y: number
}
const FARM_CHROME = {
  desktop: { hudWidth: 650, hudHeight: 88, toolsWidth: 900, toolsHeight: 68 },
  compact: { hudWidth: 580, hudHeight: 60, toolsWidth: 1100, toolsHeight: 88 },
} as const
const PASTURE_FLOOR = { left: 135, right: 1150, top: 280, bottom: 540 } as const
const PASTURE_CAT = { x: 914, y: 340, size: 56 } as const
const PASTURE_ANCHORS: Record<Enclosure, readonly WorldPoint[]> = {
  pen: [
    { x: 584, y: 514 },
    { x: 911, y: 518 },
    { x: 285, y: 500 },
    { x: 410, y: 526 },
    { x: 760, y: 502 },
    { x: 1040, y: 508 },
  ],
  nest: [
    { x: 503, y: 382 },
    { x: 777, y: 390 },
    { x: 1051, y: 378 },
    { x: 229, y: 392 },
    { x: 640, y: 397 },
    { x: 366, y: 378 },
  ],
}
const MACHINE_ANCHORS: readonly WorldPoint[] = [
  { x: 670, y: 284 },
  { x: 550, y: 360 },
  { x: 815, y: 348 },
  { x: 670, y: 430 },
  { x: 970, y: 440 },
  { x: 800, y: 515 },
]

export { FARM_CHROME, PASTURE_FLOOR, PASTURE_CAT, PASTURE_ANCHORS, MACHINE_ANCHORS }
export type { WorldPoint }

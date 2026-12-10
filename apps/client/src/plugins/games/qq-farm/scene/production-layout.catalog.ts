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
const PASTURE_CAT = { x: 1005, y: 345, size: 56 } as const
const PASTURE_ANCHORS: Record<Enclosure, readonly WorldPoint[]> = {
  pen: [
    { x: 260, y: 405 },
    { x: 620, y: 420 },
    { x: 1000, y: 410 },
    { x: 400, y: 515 },
    { x: 750, y: 480 },
    { x: 1040, y: 520 },
  ],
  nest: [
    { x: 430, y: 380 },
    { x: 820, y: 390 },
    { x: 550, y: 430 },
    { x: 230, y: 490 },
    { x: 580, y: 520 },
    { x: 900, y: 510 },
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

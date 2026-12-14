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
const PASTURE_FLOOR_CURVE = {
  troughStartY: 415,
  troughSpanY: 45,
  troughInset: 130,
  rightCurveStartY: 430,
  rightCurveSpanY: 110,
  rightCurveInset: 185,
  topRightEndY: 360,
  topRightSpanY: 80,
  topRightInset: 60,
} as const
const PASTURE_CAT = { x: 914, y: 340, size: 56 } as const
const PASTURE_ANCHORS: Record<Enclosure, readonly WorldPoint[]> = {
  pen: [
    { x: 570, y: 528 },
    { x: 800, y: 530 },
    { x: 410, y: 458 },
    { x: 630, y: 460 },
    { x: 345, y: 528 },
    { x: 825, y: 458 },
    { x: 458, y: 532 },
    { x: 685, y: 534 },
    { x: 910, y: 526 },
    { x: 955, y: 454 },
  ],
  nest: [
    { x: 485, y: 382 },
    { x: 740, y: 454 },
    { x: 775, y: 382 },
    { x: 310, y: 454 },
    { x: 520, y: 452 },
    { x: 345, y: 374 },
    { x: 1030, y: 382 },
    { x: 205, y: 378 },
    { x: 630, y: 376 },
    { x: 1045, y: 456 },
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

export {
  FARM_CHROME,
  PASTURE_FLOOR,
  PASTURE_FLOOR_CURVE,
  PASTURE_CAT,
  PASTURE_ANCHORS,
  MACHINE_ANCHORS,
}
export type { WorldPoint }

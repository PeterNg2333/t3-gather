import { FARM_CANVAS, farmCanvasLayout } from './canvas-layout.helper.ts'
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
const pastureAnchor = (enclosure: Enclosure, index: number): WorldPoint =>
  PASTURE_ANCHORS[enclosure][Math.max(0, Math.floor(index)) % PASTURE_ANCHORS[enclosure].length]
const MACHINE_ANCHORS: readonly WorldPoint[] = [
  { x: 670, y: 284 },
  { x: 550, y: 360 },
  { x: 815, y: 348 },
  { x: 670, y: 430 },
  { x: 970, y: 440 },
  { x: 800, y: 515 },
]
const productionContextLayout = (size: { width: number; height: number }, point: WorldPoint) => {
  const frame = farmCanvasLayout(size.width, size.height)
  const canvasWidth = FARM_CANVAS.width * frame.scale
  const canvasHeight = FARM_CANVAS.height * frame.scale
  const width = Math.min(frame.compact ? 260 : 320, Math.max(1, canvasWidth - 16))
  const height = Math.min(frame.compact ? 208 : 260, Math.max(1, canvasHeight - 16))
  const left = Math.max(
    frame.left + 8,
    Math.min(frame.left + canvasWidth - width - 8, frame.left + point.x * frame.scale + 16),
  )
  const top = Math.max(
    frame.top + 8,
    Math.min(frame.top + canvasHeight - height - 8, frame.top + point.y * frame.scale - height / 2),
  )
  return { frame, width, height, left, top }
}
const friendRailLayout = (size: { width: number; height: number }, expanded: boolean) => {
  const frame = farmCanvasLayout(size.width, size.height)
  const canvasWidth = FARM_CANVAS.width * frame.scale
  const canvasHeight = FARM_CANVAS.height * frame.scale
  const width = Math.min(expanded ? 156 : 44, canvasWidth - 16)
  const tools = frame.compact ? FARM_CHROME.compact : FARM_CHROME.desktop
  const dockHeight = canvasWidth <= 640 ? 64 : canvasWidth <= 1050 ? 82 : 100
  const footer = Math.max(dockHeight + 20, tools.toolsHeight * frame.scale + 24)
  const offset = expanded
    ? Math.max(8, Math.min(72, canvasHeight * 0.24, canvasHeight - footer - 140))
    : Math.max(8, Math.min(72, canvasHeight * 0.43 - 22))
  return {
    width,
    left: frame.left + canvasWidth - width - 8,
    top: frame.top + offset,
    maxHeight: expanded ? Math.max(0, canvasHeight - offset - footer) : 44,
    short: canvasHeight < 280,
  }
}
export {
  PASTURE_ANCHORS,
  PASTURE_FLOOR,
  PASTURE_CAT,
  pastureAnchor,
  MACHINE_ANCHORS,
  productionContextLayout,
  friendRailLayout,
  FARM_CHROME,
}
export type { WorldPoint }

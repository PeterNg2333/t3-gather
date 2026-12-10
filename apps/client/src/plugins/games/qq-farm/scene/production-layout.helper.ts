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
const PASTURE_ANCHORS: Record<Enclosure, readonly WorldPoint[]> = {
  pen: [
    { x: 180, y: 382 },
    { x: 345, y: 360 },
    { x: 510, y: 390 },
    { x: 190, y: 485 },
    { x: 350, y: 480 },
    { x: 510, y: 490 },
  ],
  nest: [
    { x: 780, y: 370 },
    { x: 930, y: 375 },
    { x: 1080, y: 390 },
    { x: 790, y: 485 },
    { x: 930, y: 490 },
    { x: 1070, y: 490 },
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
export { PASTURE_ANCHORS, MACHINE_ANCHORS, productionContextLayout, friendRailLayout, FARM_CHROME }
export type { WorldPoint }

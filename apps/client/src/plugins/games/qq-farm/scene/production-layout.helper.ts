import { FARM_CANVAS, farmCanvasLayout } from './canvas-layout.helper.ts'
import type { Enclosure } from '../model/types.ts'
import { FARM_CHROME, PASTURE_ANCHORS, type WorldPoint } from './production-layout.catalog.ts'

const pastureAnchor = (enclosure: Enclosure, index: number): WorldPoint =>
  PASTURE_ANCHORS[enclosure][Math.max(0, Math.floor(index)) % PASTURE_ANCHORS[enclosure].length]
const productionContextLayout = (
  size: { width: number; height: number },
  point: WorldPoint,
  expanded = false,
) => {
  const frame = farmCanvasLayout(size.width, size.height)
  const canvasWidth = FARM_CANVAS.width * frame.scale
  const canvasHeight = FARM_CANVAS.height * frame.scale
  const inset = canvasWidth < 640 ? 8 : 64
  const footer = canvasWidth < 640 ? 8 : 82
  const right = canvasWidth < 640 ? 8 : 80
  const width = Math.min(
    expanded ? 568 : frame.compact ? 260 : 320,
    Math.max(1, canvasWidth - 2 * right),
  )
  const height = Math.min(
    expanded ? 520 : frame.compact ? 208 : 260,
    Math.max(1, canvasHeight - inset - footer),
  )
  const left = Math.max(
    frame.left + 8,
    Math.min(frame.left + canvasWidth - width - right, frame.left + point.x * frame.scale + 16),
  )
  const top = Math.max(
    frame.top + inset,
    Math.min(
      frame.top + canvasHeight - height - footer,
      frame.top + point.y * frame.scale - height / 2,
    ),
  )
  return {
    frame,
    width,
    height,
    left: expanded ? frame.left + (canvasWidth - width) / 2 : left,
    top: expanded ? frame.top + (canvasHeight - height + inset - footer) / 2 : top,
  }
}
const homeButtonShown = (own: boolean, panel: string | null): boolean =>
  !own || panel === 'pasture' || panel === 'workshop'
const homeButtonLayout = (size: { width: number; height: number }) => {
  const frame = farmCanvasLayout(size.width, size.height)
  const canvasWidth = FARM_CANVAS.width * frame.scale
  const canvasHeight = FARM_CANVAS.height * frame.scale
  const narrow = canvasWidth < 640
  const clearance = narrow ? 52 : canvasWidth < 1050 ? 144 : 166
  return {
    narrow,
    clearance,
    left: narrow ? size.width - 52 : frame.left + canvasWidth - 72,
    top: frame.top + canvasHeight - clearance,
  }
}
const friendRailLayout = (
  size: { width: number; height: number },
  expanded: boolean,
  homeShown = false,
) => {
  const frame = farmCanvasLayout(size.width, size.height)
  const canvasWidth = FARM_CANVAS.width * frame.scale
  const canvasHeight = FARM_CANVAS.height * frame.scale
  const width = Math.min(expanded ? 156 : 44, canvasWidth - 16)
  const tools = frame.compact ? FARM_CHROME.compact : FARM_CHROME.desktop
  const dockHeight = canvasWidth <= 640 ? 64 : canvasWidth <= 1050 ? 82 : 100
  const footer = Math.max(
    dockHeight + 20,
    tools.toolsHeight * frame.scale + 24,
    homeShown ? homeButtonLayout(size).clearance + 8 : 0,
  )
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
  pastureAnchor,
  productionContextLayout,
  friendRailLayout,
  homeButtonLayout,
  homeButtonShown,
}

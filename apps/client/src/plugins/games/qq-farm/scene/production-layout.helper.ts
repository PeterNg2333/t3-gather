import { FARM_CANVAS, farmCanvasLayout } from './canvas-layout.helper.ts'
import type { Enclosure, PastureAnimalSlot } from '../model/types.ts'
import { animalPresentation } from './farm-world.helper.ts'
import {
  FARM_CHROME,
  PASTURE_ANCHORS,
  PASTURE_CAT,
  PASTURE_FLOOR,
  PASTURE_FLOOR_CURVE,
  type WorldPoint,
} from './production-layout.catalog.ts'

const pastureAnchor = (enclosure: Enclosure, index: number): WorldPoint =>
  PASTURE_ANCHORS[enclosure][Math.max(0, Math.floor(index)) % PASTURE_ANCHORS[enclosure].length]

const pastureFloorBounds = (y: number) => {
  const {
    troughStartY,
    troughSpanY,
    troughInset,
    rightCurveStartY,
    rightCurveSpanY,
    rightCurveInset,
    topRightEndY,
    topRightSpanY,
    topRightInset,
  } = PASTURE_FLOOR_CURVE
  const leftInset = Math.max(0, Math.min(1, (y - troughStartY) / troughSpanY)) * troughInset
  const bottomRight = Math.max(0, (y - rightCurveStartY) / rightCurveSpanY) * rightCurveInset
  const topRight = Math.max(0, (topRightEndY - y) / topRightSpanY) * topRightInset
  return {
    left: PASTURE_FLOOR.left + leftInset,
    right: PASTURE_FLOOR.right - Math.max(bottomRight, topRight),
  }
}

const pastureLayout = (
  stock: readonly PastureAnimalSlot[],
  size: { width: number; height: number } = FARM_CANVAS,
) => {
  const { scale } = farmCanvasLayout(size.width, size.height)
  const middle = FARM_CANVAS.width / 2
  const sideClearance = Math.min(328, 53 / scale)
  const span = Math.min(1, (middle - sideClearance) / 480)
  const frontFeet = Math.max(...PASTURE_ANCHORS.pen.map((point) => point.y))
  const lift = Math.min(115, Math.max(0, 56 / scale - (FARM_CANVAS.height - frontFeet)))
  const position = (point: WorldPoint) => {
    const liftRatio = 0.7 + 0.3 * Math.max(0, Math.min(1, (point.y - PASTURE_CAT.y) / 190))
    return {
      x: middle + (point.x - middle) * span,
      y: point.y - lift * liftRatio,
    }
  }
  const cat = position(PASTURE_CAT)
  const topClearance = Math.min(330, Math.max(PASTURE_FLOOR.top, 40 / scale + 50))
  const group = (enclosure: Enclosure) => {
    const animals = stock.filter((animal) => animal.enclosure === enclosure)
    const homes = animals.map((_, index) => pastureAnchor(enclosure, index))
    const anchors = homes.map(position)
    return animals.map((animal, index) => {
      const motion = animalPresentation(animal.species, animal.id, homes[index])
      const anchor = anchors[index]
      const maxUp = Math.max(0, anchor.y - Math.max(PASTURE_FLOOR.top + motion.size, topClearance))
      const travelY = -Math.min(Math.abs(motion.travelY), maxUp)
      const lowBounds = pastureFloorBounds(anchor.y)
      const highBounds = pastureFloorBounds(anchor.y + travelY)
      const floorLeft = Math.max(lowBounds.left, highBounds.left)
      const floorRight = Math.min(lowBounds.right, highBounds.right)
      const room = Math.max(0, middle - sideClearance - Math.abs(anchor.x - middle))
      const fenceRoom = Math.max(
        0,
        Math.min(anchor.x - motion.size / 2 - floorLeft, floorRight - anchor.x - motion.size / 2),
      )
      const distance = Math.abs(motion.travelX)
      const travel = Math.min(distance, room, fenceRoom)
      const durationScale = distance > 0 ? Math.max(0.65, Math.sqrt(travel / distance)) : 1
      return {
        animal,
        anchor,
        motion: {
          ...motion,
          anchorX: anchor.x,
          anchorY: anchor.y,
          duration: motion.duration * durationScale,
          travelX: Math.sign(motion.travelX) * travel,
          travelY,
        },
      }
    })
  }
  return { pen: group('pen'), nest: group('nest'), cat, lift, span }
}

type PasturePlacement = ReturnType<typeof pastureLayout>[Enclosure][number]

const contextTargetSize = (compact: boolean, expanded: boolean) => {
  if (expanded) return { width: 568, height: 520 }
  if (compact) return { width: 260, height: 208 }
  return { width: 320, height: 260 }
}

const homeButtonClearance = (canvasWidth: number): number => {
  if (canvasWidth < 640) return 52
  if (canvasWidth < 1050) return 144
  return 166
}

const dockHeightForWidth = (canvasWidth: number): number => {
  if (canvasWidth <= 640) return 64
  if (canvasWidth <= 1050) return 82
  return 100
}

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
  const target = contextTargetSize(frame.compact, expanded)
  const width = Math.min(target.width, Math.max(1, canvasWidth - 2 * right))
  const height = Math.min(target.height, Math.max(1, canvasHeight - inset - footer))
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
  const clearance = homeButtonClearance(canvasWidth)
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
  const dockHeight = dockHeightForWidth(canvasWidth)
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
  pastureFloorBounds,
  pastureLayout,
  type PasturePlacement,
  productionContextLayout,
  friendRailLayout,
  homeButtonLayout,
  homeButtonShown,
}

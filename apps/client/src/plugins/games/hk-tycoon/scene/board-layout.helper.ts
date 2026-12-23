import type { Facing } from '@/shared/types.ts'
import { BOARD_SIZE, HK_TYCOON_CANVAS } from '../model/constants.ts'

type BoardEdge = 'corner' | 'bottom' | 'left' | 'top' | 'right'

interface RectBox {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

interface TileGeometry extends RectBox {
  readonly id: number
  readonly cx: number
  readonly cy: number
  readonly edge: BoardEdge
  readonly band: RectBox | null
}

const BOARD_METRICS = {
  cornerSize: 86,
  sideWidth: 57,
  bandThickness: 18,
  boardSize: 86 * 2 + 57 * 9,
  originX: Math.floor((HK_TYCOON_CANVAS.width - (86 * 2 + 57 * 9)) / 2),
  originY: Math.floor((HK_TYCOON_CANVAS.height - (86 * 2 + 57 * 9)) / 2),
} as const

const INNER_BOARD: RectBox = {
  x: BOARD_METRICS.originX + BOARD_METRICS.cornerSize,
  y: BOARD_METRICS.originY + BOARD_METRICS.cornerSize,
  w: BOARD_METRICS.sideWidth * 9,
  h: BOARD_METRICS.sideWidth * 9,
}

const DECK_POSITIONS = {
  chest: { x: INNER_BOARD.x + 76, y: INNER_BOARD.y + 56, angle: -0.32 },
  chance: { x: INNER_BOARD.x + INNER_BOARD.w - 76, y: INNER_BOARD.y + 56, angle: 0.32 },
} as const

const CENTER_DIORAMA_POS = {
  x: INNER_BOARD.x + INNER_BOARD.w / 2,
  y: INNER_BOARD.y + 206,
  maxWidth: 300,
} as const

const CENTER_DICE_POS = {
  x: INNER_BOARD.x + INNER_BOARD.w / 2,
  y: INNER_BOARD.y + 448,
} as const

const computeBand = (edge: BoardEdge, box: RectBox): RectBox | null => {
  const b = BOARD_METRICS.bandThickness
  if (edge === 'bottom') return { x: box.x, y: box.y, w: box.w, h: b }
  if (edge === 'top') return { x: box.x, y: box.y + box.h - b, w: box.w, h: b }
  if (edge === 'left') return { x: box.x + box.w - b, y: box.y, w: b, h: box.h }
  if (edge === 'right') return { x: box.x, y: box.y, w: b, h: box.h }
  return null
}

const buildTileGeometry = (id: number): TileGeometry => {
  const { cornerSize: c, sideWidth: s, boardSize: b, originX: ox, originY: oy } = BOARD_METRICS
  const innerRight = ox + b - c
  const innerBottom = oy + b - c
  let box: RectBox
  let edge: BoardEdge
  if (id === 0) {
    box = { x: innerRight, y: innerBottom, w: c, h: c }
    edge = 'corner'
  } else if (id < 10) {
    box = { x: innerRight - id * s, y: innerBottom, w: s, h: c }
    edge = 'bottom'
  } else if (id === 10) {
    box = { x: ox, y: innerBottom, w: c, h: c }
    edge = 'corner'
  } else if (id < 20) {
    box = { x: ox, y: innerBottom - (id - 10) * s, w: c, h: s }
    edge = 'left'
  } else if (id === 20) {
    box = { x: ox, y: oy, w: c, h: c }
    edge = 'corner'
  } else if (id < 30) {
    box = { x: ox + c + (id - 21) * s, y: oy, w: s, h: c }
    edge = 'top'
  } else if (id === 30) {
    box = { x: innerRight, y: oy, w: c, h: c }
    edge = 'corner'
  } else {
    box = { x: innerRight, y: oy + c + (id - 31) * s, w: c, h: s }
    edge = 'right'
  }
  return {
    id,
    ...box,
    cx: box.x + box.w / 2,
    cy: box.y + box.h / 2,
    edge,
    band: computeBand(edge, box),
  }
}

const TILE_GEOMETRIES: readonly TileGeometry[] = Array.from({ length: BOARD_SIZE }, (_, index) =>
  buildTileGeometry(index),
)

const facingForTile = (tileId: number): Facing => {
  if (tileId < 10) return 'left'
  if (tileId < 20) return 'up'
  if (tileId < 30) return 'right'
  return 'down'
}

const playerSlotOffset = (
  slotIndex: number,
  count: number,
): { readonly dx: number; readonly dy: number } => {
  if (count <= 1) return { dx: 0, dy: 0 }
  const offsets = [
    { dx: -13, dy: -9 },
    { dx: 13, dy: -9 },
    { dx: -13, dy: 9 },
    { dx: 13, dy: 9 },
  ] as const
  return offsets[slotIndex % offsets.length] ?? { dx: 0, dy: 0 }
}

const tycoonCanvasLayout = (
  containerWidth: number,
  containerHeight: number,
): { readonly left: number; readonly top: number; readonly scale: number } => {
  if (containerWidth <= 0 || containerHeight <= 0) return { left: 0, top: 0, scale: 1 }
  const scale = Math.min(
    containerWidth / HK_TYCOON_CANVAS.width,
    containerHeight / HK_TYCOON_CANVAS.height,
  )
  const scaledW = HK_TYCOON_CANVAS.width * scale
  const scaledH = HK_TYCOON_CANVAS.height * scale
  return {
    left: Math.floor((containerWidth - scaledW) / 2),
    top: Math.floor((containerHeight - scaledH) / 2),
    scale,
  }
}

export {
  BOARD_METRICS,
  CENTER_DICE_POS,
  CENTER_DIORAMA_POS,
  DECK_POSITIONS,
  INNER_BOARD,
  TILE_GEOMETRIES,
  facingForTile,
  playerSlotOffset,
  tycoonCanvasLayout,
}
export type { BoardEdge, RectBox, TileGeometry }

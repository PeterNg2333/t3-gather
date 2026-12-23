import { PLOT_GRID } from '@/plugins/games/qq-farm/model/constants.ts'

interface FieldLayout {
  x: number
  y: number
  scale: number
  columns: number
  rows: number
}

const FIELD_LAYOUT = {
  tileWidth: 128,
  tileHeight: 64,
  stepX: 64,
  stepY: 32,
  cropHeight: 76,
} as const

const isLandscapeFarm = (width: number, height: number): boolean =>
  width >= 560 && height <= 480 && width >= height * 1.5

const resolveFieldRight = (width: number): number => {
  if (width >= 1000) return 1000
  if (width >= 480) return width * 0.79
  return width - 18
}

const resolveToolbarReserve = (displayWidth: number): number => {
  if (displayWidth <= 640) return 78
  if (displayWidth <= 1050) return 96
  return 114
}

const resolveBaseTop = (width: number, landscape: boolean): number => {
  if (width >= 1000) return 185
  if (landscape) return 48
  if (width > 480) return 94
  return 178
}

const fieldLayout = (width: number, height: number, displayScale = 1): FieldLayout => {
  const columns = PLOT_GRID.columns
  const rows = PLOT_GRID.rows
  const positions = Array.from({ length: columns * rows }, (_, index) =>
    plotPosition(index, { columns, rows }),
  )
  const minX = Math.min(...positions.map((pos) => pos.x)) - FIELD_LAYOUT.tileWidth / 2
  const maxX = Math.max(...positions.map((pos) => pos.x)) + FIELD_LAYOUT.tileWidth / 2
  const minY = Math.min(...positions.map((pos) => pos.y)) - FIELD_LAYOUT.cropHeight
  const maxY = Math.max(...positions.map((pos) => pos.y)) + FIELD_LAYOUT.tileHeight / 2
  const landscape = isLandscapeFarm(width, height)
  const left = width >= 1000 ? 250 : 18
  const right = resolveFieldRight(width)
  const physicalScale = Math.max(0.01, displayScale)
  const displayWidth = width * physicalScale
  const toolbarReserve = resolveToolbarReserve(displayWidth)
  const top = Math.max(resolveBaseTop(width, landscape), 64 / physicalScale)
  const bottom = height - Math.max(width >= 1000 ? 132 : 76, toolbarReserve / physicalScale)
  const scale = Math.max(
    0.01,
    Math.min((right - left) / (maxX - minX), (bottom - top) / (maxY - minY), 1.25),
  )
  return {
    columns,
    rows,
    x: (left + right) / 2 - ((minX + maxX) / 2) * scale,
    y: (top + bottom) / 2 - ((minY + maxY) / 2) * scale,
    scale,
  }
}

const plotPosition = (
  index: number,
  layout: Pick<FieldLayout, 'columns' | 'rows'>,
): { x: number; y: number } => {
  const column = (index % layout.columns) - (layout.columns - 1) / 2
  const row = Math.floor(index / layout.columns) - (layout.rows - 1) / 2
  return { x: (column - row) * FIELD_LAYOUT.stepX, y: (column + row) * FIELD_LAYOUT.stepY }
}

export { FIELD_LAYOUT, fieldLayout, isLandscapeFarm, plotPosition }
export type { FieldLayout }

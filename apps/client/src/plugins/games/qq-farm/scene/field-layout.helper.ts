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

const fieldLayout = (width: number, height: number, displayScale = 1): FieldLayout => {
  const columns = 6
  const rows = 3
  const positions = Array.from({ length: columns * rows }, (_, index) =>
    plotPosition(index, { columns, rows }),
  )
  const minX = Math.min(...positions.map((pos) => pos.x)) - FIELD_LAYOUT.tileWidth / 2
  const maxX = Math.max(...positions.map((pos) => pos.x)) + FIELD_LAYOUT.tileWidth / 2
  const minY = Math.min(...positions.map((pos) => pos.y)) - FIELD_LAYOUT.cropHeight
  const maxY = Math.max(...positions.map((pos) => pos.y)) + FIELD_LAYOUT.tileHeight / 2
  const landscape = isLandscapeFarm(width, height)
  const left = width >= 1000 ? 250 : 18
  const right = width >= 1000 ? 1000 : width >= 480 ? width * 0.79 : width - 18
  const physicalScale = Math.max(0.01, displayScale)
  const displayWidth = width * physicalScale
  const toolbarReserve = displayWidth <= 640 ? 78 : displayWidth <= 1050 ? 96 : 114
  const top = Math.max(
    width >= 1000 ? 185 : landscape ? 48 : width > 480 ? 94 : 178,
    64 / physicalScale,
  )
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

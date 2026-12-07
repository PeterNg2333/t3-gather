interface FieldLayout {
  x: number
  y: number
  scale: number
  columns: number
  rows: number
}

const isLandscapeFarm = (width: number, height: number): boolean =>
  width >= 560 && height <= 480 && width >= height * 1.5

const fieldLayout = (width: number, height: number, visiblePlots: number): FieldLayout => {
  const columns = width < 600 || visiblePlots <= 9 ? 3 : 6
  const rows = Math.max(1, Math.ceil(visiblePlots / columns))
  const positions = Array.from({ length: Math.max(1, visiblePlots) }, (_, index) =>
    plotPosition(index, { columns, rows }),
  )
  const minX = Math.min(...positions.map((pos) => pos.x)) - 69
  const maxX = Math.max(...positions.map((pos) => pos.x)) + 69
  const minY = Math.min(...positions.map((pos) => pos.y)) - 90
  const maxY = Math.max(...positions.map((pos) => pos.y)) + 36
  const landscape = isLandscapeFarm(width, height)
  const left = width >= 1000 ? 240 : 18
  const right = width >= 480 ? width * 0.79 : width - 18
  const top = width >= 1000 ? 160 : landscape ? 48 : width > 480 ? 94 : 178
  const bottom = height - (width >= 1000 ? 126 : 76)
  const scale = Math.max(
    0.2,
    Math.min((right - left) / (maxX - minX), (bottom - top) / (maxY - minY), 1.65),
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
  return { x: (column - row) * 70, y: (column + row) * 36 }
}

export { fieldLayout, isLandscapeFarm, plotPosition }
export type { FieldLayout }

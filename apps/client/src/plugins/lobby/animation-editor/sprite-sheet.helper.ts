interface GridSettings {
  columns: number
  rows: number
  marginX: number
  marginY: number
  gapX: number
  gapY: number
}

interface Rect {
  x: number
  y: number
  w: number
  h: number
}

interface TimelineFrame {
  cellIndex: number
  durationMs: number
}

const suggestGrid = (width: number, height: number): GridSettings => {
  const ratio = width / height
  const [columns, rows] =
    ratio >= 6
      ? [8, 1]
      : ratio >= 2
        ? [4, 1]
        : ratio >= 0.95
          ? [4, 4]
          : ratio >= 0.7
            ? [4, 5]
            : [3, 4]
  return { columns, rows, marginX: 0, marginY: 0, gapX: 0, gapY: 0 }
}

const gridCell = (
  width: number,
  height: number,
  grid: GridSettings,
  index: number,
): Rect | null => {
  const { columns, rows, marginX, marginY, gapX, gapY } = grid
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    ![columns, rows, marginX, marginY, gapX, gapY, index].every(Number.isInteger) ||
    columns < 1 ||
    rows < 1 ||
    columns > 32 ||
    rows > 32 ||
    marginX < 0 ||
    marginY < 0 ||
    gapX < 0 ||
    gapY < 0 ||
    index < 0 ||
    index >= columns * rows
  )
    return null
  const cellW = Math.floor((width - 2 * marginX - (columns - 1) * gapX) / columns)
  const cellH = Math.floor((height - 2 * marginY - (rows - 1) * gapY) / rows)
  if (cellW < 1 || cellH < 1) return null
  const column = index % columns
  const row = Math.floor(index / columns)
  const x = marginX + column * (cellW + gapX)
  const y = marginY + row * (cellH + gapY)
  if (x + cellW > width || y + cellH > height) return null
  return { x, y, w: cellW, h: cellH }
}

const timelineDuration = (frames: readonly TimelineFrame[]): number =>
  frames.reduce((sum, frame) => sum + frame.durationMs, 0)

const timelineFrameAt = (frames: readonly TimelineFrame[], timeMs: number): number => {
  if (frames.length === 0) return -1
  const duration = timelineDuration(frames)
  if (duration <= 0) return 0
  let elapsed = ((timeMs % duration) + duration) % duration
  for (let index = 0; index < frames.length; index += 1) {
    if (elapsed < frames[index].durationMs) return index
    elapsed -= frames[index].durationMs
  }
  return frames.length - 1
}

const timelineFrameStart = (frames: readonly TimelineFrame[], index: number): number =>
  frames.slice(0, index).reduce((sum, frame) => sum + frame.durationMs, 0)

export {
  gridCell,
  suggestGrid,
  timelineDuration,
  timelineFrameAt,
  timelineFrameStart,
  type GridSettings,
  type Rect,
  type TimelineFrame,
}

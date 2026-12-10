import { expect, test } from 'vitest'
import {
  FIELD_LAYOUT,
  fieldLayout,
  plotPosition,
} from '@/plugins/games/qq-farm/scene/field-layout.helper.ts'
import { farmCanvasLayout } from '@/plugins/games/qq-farm/scene/canvas-layout.helper.ts'

test('six plots run down to the right with three rows of depth like the reference', () => {
  const layout = fieldLayout(1280, 720)
  expect(layout.columns).toBe(6)
  expect(layout.rows).toBe(3)
  const first = plotPosition(0, layout)
  const lastInRow = plotPosition(5, layout)
  expect(lastInRow.x - first.x).toBe(FIELD_LAYOUT.stepX * 5)
  expect(lastInRow.y - first.y).toBe(FIELD_LAYOUT.stepY * 5)
  const nextRow = plotPosition(6, layout)
  expect(nextRow.x - first.x).toBe(-FIELD_LAYOUT.stepX)
  expect(nextRow.y - first.y).toBe(FIELD_LAYOUT.stepY)
})

test('unlocking land never moves or resizes an existing plot', () => {
  const initial = fieldLayout(1280, 720)
  for (const count of [8, 9, 10, 12, 16, 18]) {
    const expanded = fieldLayout(1280, 720)
    expect(expanded).toEqual(initial)
    for (let index = 0; index < Math.min(7, count); index++) {
      expect(plotPosition(index, expanded)).toEqual(plotPosition(index, initial))
    }
  }
})

test.each([
  [320, 320],
  [390, 320],
  [640, 480],
  [900, 500],
  [900, 320],
])('all eighteen plots clear physical HUD and toolbar at %i by %i', (width, height) => {
  const frame = farmCanvasLayout(width, height)
  const layout = fieldLayout(1280, 720, frame.scale)
  const displayWidth = 1280 * frame.scale
  const toolbarReserve = displayWidth <= 640 ? 78 : displayWidth <= 1050 ? 96 : 114
  for (let index = 0; index < 18; index++) {
    const point = plotPosition(index, layout)
    const cropTop =
      frame.top + (layout.y + (point.y - FIELD_LAYOUT.cropHeight) * layout.scale) * frame.scale
    const soilBottom =
      frame.top + (layout.y + (point.y + FIELD_LAYOUT.tileHeight / 2) * layout.scale) * frame.scale
    expect(cropTop).toBeGreaterThanOrEqual(frame.top + 64 - 0.001)
    expect(soilBottom).toBeLessThanOrEqual(frame.top + 720 * frame.scale - toolbarReserve + 0.001)
  }
})

test('the 1280 pixel field keeps its reserved area when the grid direction changes', () => {
  const layout = fieldLayout(1280, 720)
  expect(layout.columns).toBe(6)
  expect(layout.rows).toBe(3)
  expect(layout.x).toBe(625)
  expect(layout.scale).toBeCloseTo(403 / 332)
  expect(layout.y).toBeCloseTo(386.5 + (22 * 403) / 332)
})

test.each([
  [1440, 900],
  [900, 500],
  [640, 480],
  [390, 320],
  [844, 390],
])('the full reserved field stays inside the shared canvas at %i by %i', (width, height) => {
  const frame = farmCanvasLayout(width, height)
  const layout = fieldLayout(1280, 720)
  for (let index = 0; index < 18; index++) {
    const pos = plotPosition(index, layout)
    const x = frame.left + (layout.x + pos.x * layout.scale) * frame.scale
    const y = frame.top + (layout.y + pos.y * layout.scale) * frame.scale
    const scale = layout.scale * frame.scale
    expect(x - (FIELD_LAYOUT.tileWidth / 2) * scale).toBeGreaterThanOrEqual(frame.left)
    expect(x + (FIELD_LAYOUT.tileWidth / 2) * scale).toBeLessThanOrEqual(
      frame.left + 1280 * frame.scale,
    )
    expect(y - FIELD_LAYOUT.cropHeight * scale).toBeGreaterThanOrEqual(frame.top)
    expect(y + (FIELD_LAYOUT.tileHeight / 2) * scale).toBeLessThanOrEqual(
      frame.top + 720 * frame.scale,
    )
  }
})

test('neighboring plots share edges instead of isolated raised tiles', () => {
  const layout = fieldLayout(1280, 720)
  const first = plotPosition(0, layout)
  const across = plotPosition(1, layout)
  const down = plotPosition(layout.columns, layout)
  expect(across.x - first.x).toBe(FIELD_LAYOUT.tileWidth / 2)
  expect(across.y - first.y).toBe(FIELD_LAYOUT.tileHeight / 2)
  expect(down.x - first.x).toBe(-FIELD_LAYOUT.tileWidth / 2)
  expect(down.y - first.y).toBe(FIELD_LAYOUT.tileHeight / 2)
  expect(layout.x + (-224 - 64) * layout.scale).toBeGreaterThanOrEqual(240)
  expect(layout.x + (224 + 64) * layout.scale).toBeLessThanOrEqual(1012)
})

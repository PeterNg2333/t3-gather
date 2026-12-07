import { expect, test } from 'vitest'
import {
  FARM_CANVAS,
  farmCanvasLayout,
} from '@/plugins/games/qq-farm/scene/canvas-layout.helper.ts'
import { fieldLayout, plotPosition } from '@/plugins/games/qq-farm/scene/field-layout.helper.ts'

test.each([
  [320, 520],
  [640, 400],
  [844, 340],
  [1280, 720],
  [1920, 1000],
])('scene and HUD share a contained 16:9 canvas in %i × %i', (width, height) => {
  const frame = farmCanvasLayout(width, height)
  expect(frame.left).toBeGreaterThanOrEqual(0)
  expect(frame.top).toBeGreaterThanOrEqual(0)
  expect(frame.left + FARM_CANVAS.width * frame.scale).toBeLessThanOrEqual(width + 0.001)
  expect(frame.top + FARM_CANVAS.height * frame.scale).toBeLessThanOrEqual(height + 0.001)
  expect((FARM_CANVAS.width * frame.scale) / (FARM_CANVAS.height * frame.scale)).toBeCloseTo(16 / 9)
})
test.each([7, 10, 13, 18])(
  'fixed farm canvas reserves pasture, pond, and toolbar around %i plots',
  (count) => {
    const layout = fieldLayout(FARM_CANVAS.width, FARM_CANVAS.height, count)
    for (let index = 0; index < count; index++) {
      const point = plotPosition(index, layout)
      expect(layout.x + (point.x - 69) * layout.scale).toBeGreaterThanOrEqual(239.999)
      expect(layout.x + (point.x + 69) * layout.scale).toBeLessThanOrEqual(1012)
      expect(layout.y + (point.y - 90) * layout.scale).toBeGreaterThanOrEqual(160)
      expect(layout.y + (point.y + 36) * layout.scale).toBeLessThanOrEqual(594.001)
    }
  },
)

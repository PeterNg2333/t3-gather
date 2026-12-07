import { expect, test } from 'vitest'
import { fieldLayout, plotPosition } from '@/plugins/games/qq-farm/scene/field-layout.helper.ts'

test.each([
  [828, 342, 60],
  [651, 327, 55],
  [584, 552, 70],
  [464, 432, 54],
  [344, 560, 44],
  [304, 448, 44],
])('farm plots remain large and inside the play area at %i by %i', (width, height, minSize) => {
  const layout = fieldLayout(width, height, 7)
  expect(72 * layout.scale).toBeGreaterThanOrEqual(minSize)
  for (let index = 0; index < 7; index++) {
    const pos = plotPosition(index, layout)
    const x = layout.x + pos.x * layout.scale
    const y = layout.y + pos.y * layout.scale
    expect(x - 69 * layout.scale).toBeGreaterThanOrEqual(17)
    expect(x + 69 * layout.scale).toBeLessThanOrEqual(width - 17)
    expect(y - 90 * layout.scale).toBeGreaterThanOrEqual(47)
    expect(y + 36 * layout.scale).toBeLessThanOrEqual(height - 75)
  }
})

test.each([7, 10, 13, 16, 18])('expansion keeps all %i plots visible', (count) => {
  const layout = fieldLayout(828, 342, count)
  for (let index = 0; index < count; index++) {
    const pos = plotPosition(index, layout)
    expect(layout.x + (pos.x - 69) * layout.scale).toBeGreaterThanOrEqual(17)
    expect(layout.x + (pos.x + 69) * layout.scale).toBeLessThanOrEqual(828 * 0.79 + 1)
    expect(layout.y + (pos.y - 90) * layout.scale).toBeGreaterThanOrEqual(47)
    expect(layout.y + (pos.y + 36) * layout.scale).toBeLessThanOrEqual(267)
  }
})

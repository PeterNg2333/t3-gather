import { expect, test } from 'vitest'
import { lobbyCameraZoom } from '@/engine/scenes/lobby-camera.helper.ts'

test('compact camera keeps characters larger while desktop reveals more of the map', () => {
  expect(lobbyCameraZoom(640, 480, 2)).toBeGreaterThan(lobbyCameraZoom(1440, 900, 2))
  expect(lobbyCameraZoom(350, 240, 1)).toBeGreaterThanOrEqual(1.7)
})

test('desktop preserves the skin scale instead of shrinking the whole lobby', () => {
  expect(lobbyCameraZoom(1440, 900, 1.5)).toBe(1.5)
  expect(lobbyCameraZoom(1280, 800, 2)).toBe(2)
})

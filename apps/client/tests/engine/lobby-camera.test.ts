import { expect, test } from 'vitest'
import { lobbyCameraZoom, lobbyFocusOffset } from '@/engine/scenes/lobby-camera.helper.ts'

test('compact camera keeps characters larger while desktop reveals more of the map', () => {
  expect(lobbyCameraZoom(640, 480, 2)).toBe(2.5)
  expect(lobbyCameraZoom(640, 480, 2)).toBeGreaterThan(lobbyCameraZoom(1440, 900, 2))
  expect(lobbyCameraZoom(350, 240, 1)).toBeGreaterThanOrEqual(1.7)
})

test('desktop preserves the skin scale instead of shrinking the whole lobby', () => {
  expect(lobbyCameraZoom(1440, 900, 1.5)).toBe(1.5)
  expect(lobbyCameraZoom(1280, 800, 2)).toBe(2)
})

test('short screens keep the player between the controls and composer even when seated', () => {
  const zoom = lobbyCameraZoom(390, 219, 2)
  expect(zoom).toBeLessThan(2)
  expect(lobbyCameraZoom(390, 0, 2)).toBe(1.7)
  for (const lift of [0, 23]) {
    const feet = 219 / 2 + (lobbyFocusOffset(219, zoom, lift) - lift) * zoom
    expect(feet - 48 * zoom).toBeGreaterThan(46)
    expect(feet).toBeLessThanOrEqual(219 - 76)
  }
  expect(lobbyFocusOffset(180, 2, 0)).toBeLessThanOrEqual(7)
  expect(lobbyFocusOffset(480, 2, 23)).toBe(0)
})

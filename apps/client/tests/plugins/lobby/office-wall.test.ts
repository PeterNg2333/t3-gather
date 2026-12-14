import { expect, test } from 'vitest'
import { officeWall } from '@/plugins/skins/default/office-wall.helper.ts'

test('the front wall spans the lintel but leaves all four lanes open below it', () => {
  const chunk = officeWall('center', 19, 10)
  const bands = chunk.clip!
  const covered = (x: number, y: number) =>
    bands.some(
      (band) =>
        band.foreground &&
        x + 0.5 >= chunk.x + band.x &&
        x + 0.5 < chunk.x + band.x + band.w &&
        y + 0.5 >= chunk.y + band.y &&
        y + 0.5 < chunk.y + band.y + band.h,
    )
  for (let x = 19; x < 29; x++) {
    expect(covered(x, 8)).toBe(![21, 22, 27].includes(x))
    expect(covered(x, 9)).toBe(false)
    expect(covered(x, 10)).toBe(false)
    expect(covered(x, 11)).toBe(true)
    expect(covered(x, 12)).toBe(x < 22 || x > 25)
  }
  for (const band of bands) {
    expect(band.source).toBeDefined()
    for (const rect of [band, band.source!]) {
      expect(rect.w).toBeGreaterThan(0)
      expect(rect.h).toBeGreaterThan(0)
      expect(rect.x + rect.w).toBeLessThanOrEqual(chunk.w)
      expect(rect.y + rect.h).toBeLessThanOrEqual(chunk.h)
    }
  }
})

test('the original 777 plaque stays centered above a continuous lintel and an open threshold', () => {
  const { clip } = officeWall('center', 19, 10)
  const threshold = clip!.find((band) => !band.foreground && band.x === 3 && band.w === 4)
  expect(threshold).toMatchObject({ foreground: false, source: { x: 4.04, y: 10.88 } })
  const lintel = clip!.filter((band) => band.foreground && band.y > 10 && band.x >= 3 && band.x < 7)
  let edge = 3
  for (const band of lintel) {
    expect(band.x).toBeCloseTo(edge)
    expect(band.y + band.h).toBeCloseTo(threshold!.y)
    edge += band.w
  }
  expect(edge).toBeCloseTo(7)
  const plaque = lintel.find((band) => band.x < 5 && band.x + band.w > 5)!
  expect(plaque.source).toMatchObject({ y: 9.8 })
  expect(plaque.source!.x).toBeLessThan(4.25)
  expect(plaque.source!.x + plaque.source!.w).toBeGreaterThan(5.75)
  expect(plaque.source!.w).toBeCloseTo(plaque.w)
  expect(plaque.x + plaque.w / 2).toBeCloseTo(5)
  const leaves = clip!.filter((band) => band.foreground && band.y + band.h > 13)
  expect(leaves).toHaveLength(2)
  expect(leaves[0].x + leaves[0].w).toBe(3)
  expect(leaves[1].x).toBe(7)
})

test('the east wall covers the aisle up to the outside of the last desk', () => {
  const { x, clip } = officeWall('cap-right', 43, 1.7, 0, 0.89)
  for (const foreground of [true, false]) {
    const bands = clip!.filter((band) => band.foreground === foreground)
    expect(x + bands[0].w).toBeGreaterThanOrEqual(44)
    expect(bands[1].x).toBe(bands[0].w)
    expect(x + bands[1].x + bands[1].w).toBeLessThanOrEqual(45)
  }
})

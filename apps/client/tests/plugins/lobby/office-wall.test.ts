import { expect, test } from 'vitest'
import { officeWall } from '@/plugins/skins/default/office-wall.helper.ts'

test('glass panels occlude only the walls while the Office, meeting and pantry doors stay open', () => {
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
    for (const y of [11, 12]) expect(covered(x, y)).toBe(x < 22 || x > 25)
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

test('the full entrance uses the open threshold with the door leaves on either side', () => {
  const { clip } = officeWall('center', 19, 10)
  const threshold = clip!.find((band) => band.x === 3 && band.w === 4)
  expect(threshold).toMatchObject({ foreground: false, source: { x: 4.04, y: 10.88 } })
  const doors = clip!.filter((band) => band.foreground && band.y === threshold!.y)
  for (const door of doors) expect(door.x + door.w <= 3 || door.x >= 7).toBe(true)
  expect(doors.some((door) => door.x + door.w === 3)).toBe(true)
  expect(doors.some((door) => door.x === 7)).toBe(true)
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

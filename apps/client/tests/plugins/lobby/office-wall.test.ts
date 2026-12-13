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

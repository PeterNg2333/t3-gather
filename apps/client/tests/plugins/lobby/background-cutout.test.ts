import { describe, expect, test } from 'vitest'
import { cutSolidBackground } from '@/plugins/lobby/animation-editor/background-cutout.helper.ts'

const sheet = (width: number, height: number, color: readonly [number, number, number]) => {
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let index = 0; index < width * height; index += 1) {
    pixels.set([...color, 255], index * 4)
  }
  return pixels
}

describe('Creator automatic background removal', () => {
  test('cuts only the connected solid backdrop and preserves dark sprite detail', async () => {
    const pixels = sheet(20, 20, [26, 33, 45])
    for (let y = 5; y < 15; y += 1) {
      for (let x = 5; x < 15; x += 1) {
        pixels.set([42, 36, 42, 255], (y * 20 + x) * 4)
      }
    }
    pixels.set([26, 33, 45, 255], (10 * 20 + 10) * 4)
    const result = await cutSolidBackground(pixels, 20, 20)
    expect(result?.removedPixels).toBe(300)
    expect(result?.pixels).toBe(pixels)
    expect(result?.pixels.slice(0, 4)).toEqual(new Uint8ClampedArray([0, 0, 0, 0]))
    expect(result?.pixels.slice((5 * 20 + 5) * 4, (5 * 20 + 5) * 4 + 4)).toEqual(
      new Uint8ClampedArray([42, 36, 42, 255]),
    )
    expect(result?.pixels[(10 * 20 + 10) * 4 + 3]).toBe(255)
    expect(pixels[3]).toBe(0)
  })

  test('keeps transparent sources and images without a uniform border', async () => {
    const transparent = sheet(20, 20, [26, 33, 45])
    for (let x = 0; x < 20; x += 1) transparent[x * 4 + 3] = 0
    expect(await cutSolidBackground(transparent, 20, 20)).toBeNull()

    const mixed = sheet(20, 20, [26, 33, 45])
    for (let x = 0; x < 20; x += 1) mixed[x * 4] = x * 12
    expect(await cutSolidBackground(mixed, 20, 20)).toBeNull()
  })
})

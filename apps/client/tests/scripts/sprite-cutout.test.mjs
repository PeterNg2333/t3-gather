import { expect, test } from 'vitest'
import { SpriteCutout } from '#scripts/sprite-cutout.helper.mjs'

const imageFromRows = (rows) => {
  const colors = { m: [220, 20, 220, 255], p: [100, 20, 100, 255], g: [20, 150, 40, 255] }
  return {
    width: rows[0].length,
    height: rows.length,
    rgba: Buffer.from([...rows.join('')].flatMap((pixel) => colors[pixel])),
  }
}

test('removes connected matte and isolated edge noise while retaining the crop bounds', () => {
  const image = imageFromRows([
    'gmmmmmmmmm',
    'mmmmmmmmmm',
    'mmmmmmmmmm',
    'mmmggggmmm',
    'mmmggggmmm',
    'mmmggggmmm',
    'mmmggggmmm',
    'mmmmmmmmmm',
    'mmmmmmmmmm',
    'mmmmmmmmmm',
  ])
  const result = new SpriteCutout(image, { x: 0, y: 0, w: 10, h: 10 }).extract()
  expect(result).toMatchObject({ left: 3, top: 3, width: 4, height: 4 })
  expect([...result.pixels.subarray(0, 4)]).toEqual([0, 0, 0, 0])
  expect([...result.pixels.subarray(33 * 4, 34 * 4)]).toEqual([20, 150, 40, 255])
  expect(image.rgba[3]).toBe(255)
})

test('preserves enclosed dark magenta detail but removes bright matte inside the crop', () => {
  const image = imageFromRows(['mmmmm', 'mgggm', 'mgpgm', 'mgggm', 'mgmgm', 'mgggm', 'mmmmm'])
  const result = new SpriteCutout(image, { x: 0, y: 0, w: 5, h: 7 }).extract()
  expect([...result.pixels.subarray(12 * 4, 13 * 4)]).toEqual([100, 20, 100, 255])
  expect([...result.pixels.subarray(22 * 4, 23 * 4)]).toEqual([0, 0, 0, 0])
})

test('treats diagonal foreground pixels as a single component when removing edge noise', () => {
  const image = imageFromRows([
    'gmmmmmmmmm',
    'mgmmmmmmmm',
    'mmgmmmmmmm',
    'mmmgmmmmmm',
    'mmmmgmmmmm',
    'mmmmmgmmmm',
    'mmmmmmgmmm',
    'mmmmmmmgmm',
    'mmmmmmmmgm',
    'mmmmmmmmmg',
  ])
  const result = new SpriteCutout(image, { x: 0, y: 0, w: 10, h: 10 }).extract()
  expect(result).toMatchObject({ left: 0, top: 0, width: 10, height: 10 })
  expect(result.pixels[3]).toBe(255)
  expect(result.pixels.at(-1)).toBe(255)
})

test('reads the selected atlas cell using its source offset', () => {
  const image = imageFromRows(['mmmmmm', 'mmmmmm', 'mmggmm', 'mmggmm', 'mmmmmm'])
  const result = new SpriteCutout(image, { x: 1, y: 1, w: 4, h: 4 }).extract()
  expect(result).toMatchObject({ left: 1, top: 1, width: 2, height: 2 })
  expect([...result.pixels.subarray(5 * 4, 6 * 4)]).toEqual([20, 150, 40, 255])
})

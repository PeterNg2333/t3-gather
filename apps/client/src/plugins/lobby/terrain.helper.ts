import { SEASON_ART, seasonAt } from '@/shared/lobby/seasons.catalog.ts'
import { CHUNK_SIZE, LANDSCAPE, terrainAt, TERRAIN } from './landscape.catalog.ts'

const SAMPLES = 16
const CHUNK_PIXELS = CHUNK_SIZE * SAMPLES
const noise = (x: number, y: number) => {
  let n = Math.imul(x, 0x1f1f1f1f) ^ Math.imul(y, 0x6c8e9cf5)
  n = Math.imul(n ^ (n >>> 15), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const shade = (color: number, delta: number) => {
  const channel = (n: number) =>
    Math.max(0, Math.min(255, ((color >> n) & 255) + Math.round(delta)))
  return (channel(16) << 16) | (channel(8) << 8) | channel(0)
}
const sample = (x: number, y: number, field: (x: number, y: number) => number) => {
  const col = Math.floor(x),
    row = Math.floor(y)
  const top = mix(field(col, row), field(col + 1, row), x - col)
  const bottom = mix(field(col, row + 1), field(col + 1, row + 1), x - col)
  return mix(top, bottom, y - row)
}

const sea = (x: number, y: number) => {
  const tile = terrainAt(Math.min(x, LANDSCAPE.width - 1), Math.min(y, LANDSCAPE.height - 1))
  return tile === TERRAIN.sea || tile === TERRAIN.pier ? 1 : 0
}

const track = (x: number, y: number) => (terrainAt(x, y) === TERRAIN.trail ? 1 : 0)

const coastPixel = (depth: number, light: number, wave: number) => {
  if (depth < 0.27) return shade(0xb69962, light * 1.8)
  if (depth < 0.53) return shade(0xf1d699, light)
  if (depth < 0.61) return shade(0xcbb180, light)
  if (depth < 0.7) return shade(0xebfff0, light)
  if (depth < 0.95) return shade(0x7fcabc, light)
  if (depth < 1.2) return shade(0x54b5ae, light + wave)
  if (depth < 1.56) return shade(0x3e9fa3, light + wave)
  return shade(0x2e8696, light + wave)
}

const blend = (a: number, b: number, t: number) => {
  if (a === b) return a
  const r = Math.round(mix(a >> 16, b >> 16, t))
  const g = Math.round(mix((a >> 8) & 255, (b >> 8) & 255, t))
  const blue = Math.round(mix(a & 255, b & 255, t))
  return (r << 16) | (g << 8) | blue
}

const turf = (x: number, y: number) => SEASON_ART[seasonAt(x, y)].turf
const smooth = (a: number, b: number, c: number) => blend(blend(a, c, 0.5), b, 0.5)
const strip = (x: number, y: number) => smooth(turf(x - 1, y), turf(x, y), turf(x + 1, y))
const palette = Array.from({ length: LANDSCAPE.height + 2 }, (_, j) =>
  Array.from({ length: LANDSCAPE.width + 2 }, (_, i) => {
    const x = i - 0.5,
      y = j - 0.5
    return smooth(strip(x, y - 1), strip(x, y), strip(x, y + 1))
  }),
)

const turfAt = (u: number, v: number) => {
  const x = Math.floor(u) + 1
  const y = Math.floor(v) + 1
  const dx = u - x + 1,
    dy = v - y + 1
  const north = blend(palette[y][x], palette[y][x + 1], dx)
  const south = blend(palette[y + 1][x], palette[y + 1][x + 1], dx)
  return blend(north, south, dy)
}

const groundPixel = (x: number, y: number) => {
  const grain = noise(x, y) - 0.5
  const patch = sample(x / 5, y / 5, noise) - 0.5
  const sunlight = sample(x / 31, y / 31, noise) - 0.5
  const u = (x + 0.5) / SAMPLES - 0.5
  const v = (y + 0.5) / SAMPLES - 0.5
  const edge = grain * 0.11 + patch * 0.24 + sunlight * 0.09
  const light = grain * 3 + patch * 6 + sunlight * 14
  const ocean = sample(u, v, sea)
  if (ocean > 0.09) {
    const swell = sample(u / 2, v / 2, seaDistance)
    const depth = ocean + edge + Math.max(0, swell - 0.5)
    if (depth > 0.22) return coastPixel(depth, light, Math.sin(x / 22 + y / 5) * 2)
  }
  const path = sample(u, v, track) + edge
  if (path > 0.5) return shade(grain > 0.475 ? 0xcfad74 : 0xe6c68b, light * 1.45)
  if (path > 0.44) return shade(0xb09758, light)
  if (path > 0.39) return shade(turfAt(u, v), light - 15)
  return shade(turfAt(u, v), light + Math.round(patch * 3) * 2)
}

const seaDistance = (x: number, y: number) =>
  sea(2 * x, 2 * y) + sea(2 * x - 2, 2 * y) * 0.52 + sea(2 * x, 2 * y - 2) * 0.43

const paintChunk = (pixels: Uint8ClampedArray, x: number, y: number) => {
  for (let row = 0; row < CHUNK_PIXELS; row++) {
    for (let col = 0; col < CHUNK_PIXELS; col++) {
      const color = groundPixel(x * SAMPLES + col, y * SAMPLES + row)
      const index = (row * CHUNK_PIXELS + col) * 4
      pixels[index] = color >> 16
      pixels[index + 1] = (color >> 8) & 255
      pixels[index + 2] = color & 255
      pixels[index + 3] = 255
    }
  }
}
export { CHUNK_PIXELS, paintChunk, noise }

import type { WorldMap } from '@/engine/types.ts'
import { effectiveSeasonAt } from '@/shared/lobby/seasons.catalog.ts'
import type {
  LobbyEnvironment,
  LobbyFloorChunk,
  LobbySurfaceCover,
  LobbySurfacePalette,
} from '@/shared/lobby/theme.dto.ts'

const SURFACE_PX_PER_TILE = 12

const SURFACE_FLOORS = {
  indoor: new Set<string>(['floor-carpet', 'floor-meeting', 'floor-lounge']),
  sea: new Set<string>(['floor-sea-ice', 'floor-pier']),
  ground: new Set<string>(['floor', 'floor-grass', 'floor-lawn', 'floor-hall']),
  road: new Set<string>(['floor-road-h', 'floor-road-v', 'floor-bridge']),
} as const

type Rgb = readonly [number, number, number]

interface RoundStoneZone {
  cx: number
  cy: number
  radius: number
}

const parseHexRgb = (hex: string, fallback: Rgb): Rgb => {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex
  if (clean.length !== 6) return fallback
  const value = Number.parseInt(clean, 16)
  if (Number.isNaN(value)) return fallback
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

const parseHexInt = (hex: string | undefined, fallback: number): number => {
  if (!hex) return fallback
  const value = Number.parseInt(hex.replace('#', ''), 16)
  return Number.isNaN(value) ? fallback : value
}

const rgbaString = (rgb: Rgb, alpha: number): string =>
  `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`

const clampByte = (value: number): number => Math.max(0, Math.min(255, Math.round(value)))

const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  clampByte(a[0] + (b[0] - a[0]) * t),
  clampByte(a[1] + (b[1] - a[1]) * t),
  clampByte(a[2] + (b[2] - a[2]) * t),
]

const extractRoundStoneZones = (chunks?: readonly LobbyFloorChunk[]): readonly RoundStoneZone[] => {
  if (!chunks) return []
  const zones: RoundStoneZone[] = []
  for (const chunk of chunks) {
    for (const region of chunk.clip ?? []) {
      if (region.radius && region.radius > 0.5) {
        zones.push({
          cx: chunk.x + region.x + region.w / 2,
          cy: chunk.y + region.y + region.h / 2,
          radius: region.radius + 0.07,
        })
      }
    }
  }
  return zones
}

const findRoundZone = (
  tx: number,
  ty: number,
  zones: readonly RoundStoneZone[],
): { zone: RoundStoneZone; dist: number } | null => {
  for (const zone of zones) {
    const dist = Math.hypot(tx - zone.cx, ty - zone.cy)
    if (dist <= zone.radius) return { zone, dist }
  }
  return null
}

const isIndoorTile = (world: WorldMap, x: number, y: number): boolean => {
  if (!world.isInside(x, y)) return false
  const floor = world.floorAt(x, y)
  if (floor === null) return false
  if (SURFACE_FLOORS.indoor.has(floor)) return true
  if (floor === 'floor-road-v') {
    const north = world.floorAt(x, y - 1)
    return north !== null && SURFACE_FLOORS.indoor.has(north)
  }
  return false
}

const isOutdoorLandFloor = (world: WorldMap, x: number, y: number): boolean => {
  if (!world.isInside(x, y)) return false
  const floor = world.floorAt(x, y)
  if (floor === null || SURFACE_FLOORS.sea.has(floor)) return false
  return !isIndoorTile(world, x, y)
}

const isSurfaceSeasonActive = (
  tx: number,
  ty: number,
  cover: LobbySurfaceCover,
  environment?: LobbyEnvironment,
): boolean => {
  if (!cover.seasons || cover.seasons.length === 0) return true
  const season = effectiveSeasonAt(tx, ty, environment?.seasonMap, environment?.seasonOverride)
  return cover.seasons.includes(season)
}

const hash2d = (x: number, y: number): number => {
  let n = Math.imul(x, 0x1f1f1f1f) ^ Math.imul(y, 0x6c8e9cf5)
  n = Math.imul(n ^ (n >>> 15), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

const smoothNoise = (x: number, y: number): number => {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const a = hash2d(ix, iy)
  const b = hash2d(ix + 1, iy)
  const c = hash2d(ix, iy + 1)
  const d = hash2d(ix + 1, iy + 1)
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}

const surfaceHeight = (tx: number, ty: number): number =>
  smoothNoise(tx * 0.24, ty * 0.24) * 0.56 +
  smoothNoise(tx * 0.68 + 19, ty * 0.68 - 11) * 0.3 +
  smoothNoise(tx * 2.1 - 7, ty * 2.1 + 31) * 0.14

const isGroundOrTrail = (floor: string | null): boolean =>
  floor !== null && (SURFACE_FLOORS.ground.has(floor) || floor === 'floor-trail')

const isSurfaceGroundTile = (world: WorldMap, x: number, y: number): boolean => {
  if (!world.isInside(x, y)) return false
  const floor = world.floorAt(x, y)
  if (floor !== null) return SURFACE_FLOORS.ground.has(floor)
  if (x === 0 || y === 0) {
    return isGroundOrTrail(
      world.floorAt(Math.min(world.width - 1, x + 1), Math.min(world.height - 1, y + 1)),
    )
  }
  let neighbors = 0
  for (const [dx, dy] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ]) {
    if (isGroundOrTrail(world.floorAt(x + dx, y + dy))) neighbors += 1
  }
  return neighbors >= 2
}

const isSurfaceBlanketTile = (world: WorldMap, x: number, y: number): boolean => {
  if (!world.isInside(x, y)) return false
  if (isOutdoorLandFloor(world, x, y)) return true
  if (world.floorAt(x, y) !== null) return false
  if (x === 0 && y === 0) return isOutdoorLandFloor(world, 1, 1)
  return (
    isOutdoorLandFloor(world, x, y + 1) ||
    isOutdoorLandFloor(world, x, y - 1) ||
    isOutdoorLandFloor(world, x - 1, y) ||
    isOutdoorLandFloor(world, x + 1, y)
  )
}

const isSurfaceRoadTile = (
  world: WorldMap,
  x: number,
  y: number,
  roundZones: readonly RoundStoneZone[],
): boolean => {
  if (!world.isInside(x, y)) return false
  if (isIndoorTile(world, x, y) || isIndoorTile(world, x, y - 1)) return false
  const floor = world.floorAt(x, y)
  if (floor === null) return false
  if (floor === 'floor-road-v' && world.floorAt(x - 1, y) === 'floor-river') return false
  return SURFACE_FLOORS.road.has(floor) || findRoundZone(x + 0.5, y + 0.5, roundZones) !== null
}

const sampledMask = (tx: number, ty: number, check: (x: number, y: number) => boolean): number => {
  const x = tx - 0.5
  const y = ty - 0.5
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const a = check(ix, iy) ? 1 : 0
  const b = check(ix + 1, iy) ? 1 : 0
  const c = check(ix, iy + 1) ? 1 : 0
  const d = check(ix + 1, iy + 1) ? 1 : 0
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
}

interface ResolvedSurfaceColors {
  base: Rgb
  shadow: Rgb
  trailWall: Rgb
  trailMid: Rgb
  trailFloor: Rgb
  trailRim: Rgb
}

const resolveSurfaceColors = (palette: LobbySurfacePalette): ResolvedSurfaceColors => {
  const base = parseHexRgb(palette.base, [235, 244, 252])
  const shadow = parseHexRgb(palette.shadow, [176, 204, 232])
  const trailWall = parseHexRgb(palette.trailWall ?? palette.shadow, [142, 174, 218])
  const trailFloor = parseHexRgb(palette.trailFloor ?? palette.base, [208, 224, 243])
  const trailRim = parseHexRgb(palette.trailRim ?? '#f6fbff', [246, 251, 255])
  return {
    base,
    shadow,
    trailWall,
    trailMid: mixRgb(trailWall, trailFloor, 0.44),
    trailFloor,
    trailRim,
  }
}

const shadeSurfacePixel = (
  tx: number,
  ty: number,
  edgeShadow: number,
  colors: ResolvedSurfaceColors,
): Rgb => {
  const h = surfaceHeight(tx, ty)
  const hx = surfaceHeight(tx + 0.14, ty)
  const hy = surfaceHeight(tx, ty + 0.14)
  const slope = (h - hx) * 4.4 + (h - hy) * 5.2
  const drift = (h - 0.5) * 24
  const sparkle = hash2d(Math.floor(tx * 12), Math.floor(ty * 12)) > 0.992 && slope > 0.02 ? 16 : 0
  const shadowAmount = Math.max(0, Math.min(0.65, edgeShadow * 0.45 - slope * 0.25))
  const mixed = mixRgb(colors.base, colors.shadow, shadowAmount)
  const lift = Math.max(0, slope * 38) + drift + sparkle
  return [
    clampByte(mixed[0] + lift * 0.92),
    clampByte(mixed[1] + lift * 0.72),
    clampByte(mixed[2] + lift * 0.36),
  ]
}

const shadeTrailPixel = (
  tx: number,
  ty: number,
  trailMask: number,
  northTrail: number,
  southTrail: number,
  colors: ResolvedSurfaceColors,
): Rgb => {
  const grain = (smoothNoise(tx * 2.8 + 7, ty * 2.8 - 11) - 0.5) * 14
  let chosen = colors.trailFloor
  if (trailMask > 0.34 && northTrail < 0.42) chosen = colors.trailWall
  else if (trailMask > 0.34 && southTrail < 0.34) chosen = colors.trailRim
  else if (trailMask < 0.62) chosen = colors.trailMid
  return [
    clampByte(chosen[0] + grain),
    clampByte(chosen[1] + grain * 0.9),
    clampByte(chosen[2] + grain * 0.6),
  ]
}

const paintSurfaceCanvas = (
  ctx: CanvasRenderingContext2D,
  world: WorldMap,
  cover: LobbySurfaceCover,
  pxPerTile = SURFACE_PX_PER_TILE,
  environment?: LobbyEnvironment,
): void => {
  const width = world.width * pxPerTile
  const height = world.height * pxPerTile
  const image = ctx.createImageData(width, height)
  const data = image.data
  const colors = resolveSurfaceColors(cover.palette)
  const anyCheck = (x: number, y: number) =>
    isSurfaceBlanketTile(world, x, y) && isSurfaceSeasonActive(x + 0.5, y + 0.5, cover, environment)
  const trailCheck = (x: number, y: number) =>
    world.isInside(x, y) &&
    world.floorAt(x, y) === 'floor-trail' &&
    isSurfaceSeasonActive(x + 0.5, y + 0.5, cover, environment)

  for (let py = 0; py < height; py += 1) {
    const ty = (py + 0.5) / pxPerTile
    const row = Math.floor(ty)
    for (let px = 0; px < width; px += 1) {
      const tx = (px + 0.5) / pxPerTile
      if (isIndoorTile(world, Math.floor(tx), row)) continue
      const wobble = (smoothNoise(tx * 1.9 + 5, ty * 1.9 - 3) - 0.5) * 0.28
      const coverage = sampledMask(tx, ty, anyCheck) + wobble
      if (coverage <= 0.24) continue
      const alpha = Math.min(1, (coverage - 0.24) / 0.34)
      const trail = sampledMask(tx, ty, trailCheck) + wobble * 0.45
      let rgb: Rgb
      if (trail > 0.34) {
        const northTrail = sampledMask(tx, ty - 0.24, trailCheck) + wobble * 0.45
        const southTrail = sampledMask(tx, ty + 0.2, trailCheck) + wobble * 0.45
        rgb = shadeTrailPixel(tx, ty, trail, northTrail, southTrail, colors)
      } else {
        const edgeLip = coverage < 0.78 ? (0.78 - coverage) / 0.54 : 0
        rgb = shadeSurfacePixel(tx, ty, edgeLip * 0.65, colors)
      }
      const index = (py * width + px) * 4
      data[index] = rgb[0]
      data[index + 1] = rgb[1]
      data[index + 2] = rgb[2]
      data[index + 3] = clampByte(alpha * 255)
    }
  }
  ctx.putImageData(image, 0, 0)
}

const paintRoadDustingCanvas = (
  ctx: CanvasRenderingContext2D,
  world: WorldMap,
  cover: LobbySurfaceCover,
  roundZones: readonly RoundStoneZone[],
  pxPerTile = SURFACE_PX_PER_TILE,
  environment?: LobbyEnvironment,
): void => {
  const width = world.width * pxPerTile
  const height = world.height * pxPerTile
  const image = ctx.createImageData(width, height)
  const data = image.data
  const colors = resolveSurfaceColors(cover.palette)
  const maxOpacity = cover.roadDusting?.opacity ?? 0.72
  const roadCheck = (x: number, y: number) =>
    isSurfaceRoadTile(world, x, y, roundZones) &&
    isSurfaceSeasonActive(x + 0.5, y + 0.5, cover, environment)
  const groundCheck = (x: number, y: number) =>
    isSurfaceGroundTile(world, x, y) && isSurfaceSeasonActive(x + 0.5, y + 0.5, cover, environment)

  for (let py = 0; py < height; py += 1) {
    const ty = (py + 0.5) / pxPerTile
    const row = Math.floor(ty)
    for (let px = 0; px < width; px += 1) {
      const tx = (px + 0.5) / pxPerTile
      if (isIndoorTile(world, Math.floor(tx), row)) continue
      const hitRound = findRoundZone(tx, ty, roundZones)
      const road = hitRound ? 1 : sampledMask(tx, ty, roadCheck)
      if (road <= 0.15) continue

      const roundRim = hitRound
        ? Math.max(0, (hitRound.dist - (hitRound.zone.radius - 0.5)) / 0.55)
        : 0
      const edgeSpill = Math.max(sampledMask(tx, ty, groundCheck) * 0.72, roundRim * 0.65)
      const driftNoise = smoothNoise(tx * 1.35 + 11, ty * 1.35 + 23)
      const finePatch = smoothNoise(tx * 2.9 - 17, ty * 2.9 + 7)
      const edgeDrift = edgeSpill * 1.05 + (driftNoise - 0.42) * 0.5
      const cobbleDust = driftNoise * 0.52 + finePatch * 0.48 - 0.56
      const strength = Math.max(edgeDrift - 0.16, cobbleDust * 1.05)
      if (strength <= 0) continue

      const alpha = Math.min(maxOpacity, strength * 1.05) * Math.min(1, road * 1.3)
      const [r, g, b] = shadeSurfacePixel(tx, ty, edgeSpill > 0.25 ? 0.16 : 0.32, colors)
      const index = (py * width + px) * 4
      data[index] = r
      data[index + 1] = g
      data[index + 2] = b
      data[index + 3] = clampByte(alpha * 255)
    }
  }
  ctx.putImageData(image, 0, 0)
}

export {
  SURFACE_PX_PER_TILE,
  clampByte,
  extractRoundStoneZones,
  hash2d,
  isIndoorTile,
  isSurfaceBlanketTile,
  isSurfaceGroundTile,
  isSurfaceRoadTile,
  isSurfaceSeasonActive,
  mixRgb,
  paintRoadDustingCanvas,
  paintSurfaceCanvas,
  parseHexInt,
  parseHexRgb,
  rgbaString,
  sampledMask,
  smoothNoise,
}
export type { Rgb, RoundStoneZone }

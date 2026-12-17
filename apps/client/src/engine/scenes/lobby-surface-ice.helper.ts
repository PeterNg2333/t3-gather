import type { WorldMap } from '@/engine/types.ts'
import type { LobbySurfaceCover } from '@/shared/lobby/theme.dto.ts'
import {
  SURFACE_PX_PER_TILE,
  clampByte,
  hash2d,
  mixRgb,
  parseHexRgb,
  rgbaString,
  sampledMask,
  smoothNoise,
} from './lobby-surface-art.helper.ts'

const drawIceBoundaryRocks = (
  ctx: CanvasRenderingContext2D,
  world: WorldMap,
  iceCheck: (x: number, y: number) => boolean,
  pxPerTile: number,
  rockColor: string,
  capColor: string,
): void => {
  for (let y = 1; y < world.height - 1; y += 1) {
    for (let x = 1; x < world.width - 1; x += 1) {
      if (world.floorAt(x, y) !== 'floor-sea-ice') continue
      const touchesOpenSea = [
        [0, 1],
        [1, 0],
        [-1, 0],
        [0, -1],
      ].some(([dx, dy]) => !world.isWalkable(x + dx, y + dy) && !iceCheck(x + dx, y + dy))
      if (!touchesOpenSea) continue
      const seed = hash2d(x * 7 + 3, y * 11 + 5)
      if (seed < 0.2) continue
      const cx = (x + 0.5 + (seed - 0.5) * 0.32) * pxPerTile
      const cy = (y + 0.72) * pxPerTile
      const rx = (0.36 + (seed % 0.22)) * pxPerTile
      const ry = rx * 0.62
      ctx.save()
      ctx.fillStyle = 'rgba(28, 72, 92, 0.36)'
      ctx.beginPath()
      ctx.ellipse(cx + 0.8, cy + 1.5, rx * 1.08, ry * 0.9, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = rockColor
      ctx.strokeStyle = '#536875'
      ctx.lineWidth = 0.9
      ctx.beginPath()
      ctx.ellipse(cx, cy, rx, ry, (seed - 0.5) * 0.4, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = capColor
      ctx.beginPath()
      ctx.ellipse(cx - rx * 0.12, cy - ry * 0.28, rx * 0.76, ry * 0.48, -0.1, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
  }
}

const drawIceCracks = (
  ctx: CanvasRenderingContext2D,
  world: WorldMap,
  isOpenIce: (x: number, y: number) => boolean,
  pxPerTile: number,
  strokeStyle: string,
): void => {
  ctx.save()
  ctx.strokeStyle = strokeStyle
  ctx.lineWidth = 0.95
  for (let y = 14; y <= world.height - 3; y += 3) {
    for (let x = 2; x <= world.width - 3; x += 4) {
      if (!isOpenIce(x, y)) continue
      const cx = (x + 0.5) * pxPerTile
      const cy = (y + 0.5) * pxPerTile
      ctx.beginPath()
      ctx.moveTo(cx - 7, cy - 3)
      ctx.lineTo(cx, cy + 1)
      ctx.lineTo(cx + 8, cy - 2)
      ctx.moveTo(cx, cy + 1)
      ctx.lineTo(cx + 3, cy + 6)
      ctx.stroke()
    }
  }
  ctx.restore()
}

const paintCoastalIceCanvas = (
  ctx: CanvasRenderingContext2D,
  world: WorldMap,
  cover: LobbySurfaceCover,
  pxPerTile = SURFACE_PX_PER_TILE,
): void => {
  const width = world.width * pxPerTile
  const height = world.height * pxPerTile
  const image = ctx.createImageData(width, height)
  const data = image.data
  const baseIce = parseHexRgb(cover.seaIce?.color ?? '#a8daf2', [168, 218, 242])
  const glintIce = parseHexRgb(cover.seaIce?.glintColor ?? '#f2fbff', [242, 251, 255])
  const iceCheck = (x: number, y: number) =>
    world.isInside(x, y) && world.floorAt(x, y) === 'floor-sea-ice'
  const bridgeCheck = (x: number, y: number) =>
    world.isInside(x, y) &&
    (world.floorAt(x, y) === 'floor-bridge' || world.floorAt(x, y) === 'floor-pier')

  for (let py = 0; py < height; py += 1) {
    const ty = (py + 0.5) / pxPerTile
    for (let px = 0; px < width; px += 1) {
      const tx = (px + 0.5) / pxPerTile
      const wobble = (smoothNoise(tx * 1.7 + 4, ty * 1.7 - 6) - 0.5) * 0.26
      const ice = sampledMask(tx, ty, iceCheck) + wobble
      if (ice <= 0.2 || sampledMask(tx, ty, bridgeCheck) > 0.42) continue

      const broad = smoothNoise(tx * 0.8 + 7, ty * 0.8 + 13)
      const frost = smoothNoise(tx * 2.3 + 3, ty * 2.3 - 9)
      const rim = ice < 0.72 ? (0.72 - ice) / 0.52 : 0
      const glint = broad * 0.65 + frost * 0.35 > 0.72 ? 0.26 : 0
      const [r, g, b] = mixRgb(baseIce, glintIce, Math.min(1, frost * 0.3 + rim * 0.55 + glint))
      const index = (py * width + px) * 4
      data[index] = r
      data[index + 1] = g
      data[index + 2] = b
      data[index + 3] = clampByte(Math.min(0.9, (ice - 0.2) * 1.65) * 255)
    }
  }
  ctx.putImageData(image, 0, 0)
  drawIceCracks(
    ctx,
    world,
    (x, y) => iceCheck(x, y) && !bridgeCheck(x, y),
    pxPerTile,
    rgbaString(glintIce, 0.65),
  )
  drawIceBoundaryRocks(
    ctx,
    world,
    iceCheck,
    pxPerTile,
    cover.seaIce?.rockColor ?? '#92a6b4',
    cover.palette.trailRim ?? '#eef8ff',
  )
}

export { drawIceBoundaryRocks, drawIceCracks, paintCoastalIceCanvas }

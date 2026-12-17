import type Phaser from 'phaser'
import { LOBBY_SURFACE_CONFIG as SURFACE } from '@/engine/constants.ts'
import type { WorldMap } from '@/engine/types.ts'
import { ensureDrawnTexture } from './lobby-art.helper.ts'
import {
  SURFACE_PX_PER_TILE,
  hash2d,
  parseHexRgb,
  rgbaString,
  type Rgb,
} from './lobby-surface-art.helper.ts'

interface DynamicSurfaceCanvas {
  key: string
  texture: Phaser.Textures.CanvasTexture
  ctx: CanvasRenderingContext2D
  base: HTMLCanvasElement | null
  image: Phaser.GameObjects.Image
}

interface CarveBrushColors {
  wall: Rgb
  floor: Rgb
  lip: Rgb
}

let surfaceSeq = 0

const fadeRatio = (ageMs: number, lifeMs: number, fadeStart: number): number => {
  const progress = ageMs / lifeMs
  if (progress <= fadeStart) return 1
  return Math.max(0, 1 - (progress - fadeStart) / (1 - fadeStart))
}

const drawSurfaceSprites = (scene: Phaser.Scene): void => {
  const { textures } = SURFACE
  ensureDrawnTexture(scene, textures.footprint, 20, 26, (art) => {
    art.fillStyle(0xffffff, 0.65).fillEllipse(10, 15.5, 13, 19)
    art.fillStyle(0xd8e2ec, 0.78).fillEllipse(10, 10.5, 9.5, 11.5)
    art.fillStyle(0xc4d3e2, 0.72).fillEllipse(10, 19, 8, 7)
    art.fillStyle(0xa8bdd2, 0.5).fillEllipse(10, 11, 6, 7)
  })
  ensureDrawnTexture(scene, textures.puff, 16, 16, (art) => {
    art.fillStyle(0xffffff, 0.36).fillCircle(8, 8, 7)
    art.fillStyle(0xffffff, 0.82).fillCircle(8, 8, 4.5)
  })
}

const createSurfaceCanvas = (
  scene: Phaser.Scene,
  world: WorldMap,
  tileSize: number,
  slot: string,
  depth: number,
  paint: (ctx: CanvasRenderingContext2D, world: WorldMap, pxPerTile: number) => void,
): DynamicSurfaceCanvas | null => {
  surfaceSeq += 1
  const key = `lobby:surface-${slot}-${surfaceSeq}`
  const widthPx = world.width * SURFACE_PX_PER_TILE
  const heightPx = world.height * SURFACE_PX_PER_TILE
  const texture = scene.textures.createCanvas(key, widthPx, heightPx)
  if (!texture) return null
  const ctx = texture.getContext()
  paint(ctx, world, SURFACE_PX_PER_TILE)
  texture.refresh()
  const source = texture.getCanvas?.()
  let base: HTMLCanvasElement | null = null
  if (source && typeof document !== 'undefined') {
    base = document.createElement('canvas')
    base.width = source.width
    base.height = source.height
    base.getContext('2d')?.drawImage(source, 0, 0)
  }
  const image = scene.add
    .image(0, 0, key)
    .setOrigin(0, 0)
    .setDisplaySize(world.width * tileSize, world.height * tileSize)
    .setDepth(depth)
  return { key, texture, ctx, base, image }
}

const destroySurfaceCanvas = (scene: Phaser.Scene, surface: DynamicSurfaceCanvas | null): void => {
  if (!surface) return
  surface.image.destroy()
  if (scene.textures.exists(surface.key)) {
    scene.textures.remove(surface.key)
  }
}

const brushSoftCircle = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  innerColor: string,
  outerColor: string,
): void => {
  const gradient = ctx.createRadialGradient(cx, cy, radius * 0.18, cx, cy, radius)
  if (gradient && typeof gradient.addColorStop === 'function') {
    gradient.addColorStop(0, innerColor)
    gradient.addColorStop(0.68, innerColor)
    gradient.addColorStop(1, outerColor)
    ctx.fillStyle = gradient
  } else {
    ctx.fillStyle = innerColor
  }
  ctx.beginPath()
  ctx.arc(cx, cy, radius, 0, Math.PI * 2)
  ctx.fill()
}

const pressSurfaceStep = (
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  shadowColor: Rgb,
  lipColor: Rgb,
  pxPerTile = SURFACE_PX_PER_TILE,
): void => {
  const dist = Math.hypot(x1 - x0, y1 - y0)
  const steps = Math.max(1, Math.ceil(dist / 0.14))
  const trenchRadius = 0.24 * pxPerTile
  const rimRadius = 0.34 * pxPerTile
  ctx.save()
  ctx.globalCompositeOperation = 'source-atop'
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps
    const cx = (x0 + (x1 - x0) * t) * pxPerTile
    const cy = (y0 + (y1 - y0) * t) * pxPerTile
    brushSoftCircle(
      ctx,
      cx,
      cy + 1.1,
      rimRadius,
      rgbaString(lipColor, 0.42),
      rgbaString(lipColor, 0),
    )
    brushSoftCircle(
      ctx,
      cx,
      cy - 0.5,
      trenchRadius,
      rgbaString(shadowColor, 0.36),
      rgbaString(shadowColor, 0),
    )
  }
  ctx.restore()
}

const carveSurfaceSegment = (
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radiusTiles: number,
  colors: CarveBrushColors,
  eraseOverlay = false,
  pxPerTile = SURFACE_PX_PER_TILE,
): void => {
  const dist = Math.hypot(x1 - x0, y1 - y0)
  const steps = Math.max(1, Math.ceil(dist / 0.16))
  const radiusPx = radiusTiles * pxPerTile
  ctx.save()
  if (eraseOverlay) {
    ctx.globalCompositeOperation = 'destination-out'
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps
      const cx = (x0 + (x1 - x0) * t) * pxPerTile
      const cy = (y0 + (y1 - y0) * t) * pxPerTile
      brushSoftCircle(ctx, cx, cy, radiusPx * 0.95, 'rgba(0, 0, 0, 0.35)', 'rgba(0, 0, 0, 0)')
    }
    ctx.restore()
    return
  }

  ctx.globalCompositeOperation = 'source-atop'
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps
    const cx = (x0 + (x1 - x0) * t) * pxPerTile
    const cy = (y0 + (y1 - y0) * t) * pxPerTile
    const jitter = (hash2d(Math.round(cx), Math.round(cy)) - 0.5) * 1.1
    const r = radiusPx * (0.94 + jitter * 0.08)
    brushSoftCircle(
      ctx,
      cx,
      cy + r * 0.34,
      r * 1.16,
      rgbaString(colors.lip, 0.58),
      rgbaString(colors.lip, 0),
    )
    brushSoftCircle(
      ctx,
      cx,
      cy - r * 0.18,
      r * 0.96,
      rgbaString(colors.wall, 0.52),
      rgbaString(colors.wall, 0),
    )
    brushSoftCircle(
      ctx,
      cx,
      cy + r * 0.08,
      r * 0.72,
      rgbaString(colors.floor, 0.44),
      rgbaString(colors.floor, 0),
    )
  }
  ctx.restore()
}

const restoreSurfaceSpot = (
  surface: DynamicSurfaceCanvas | null,
  tileX: number,
  tileY: number,
  radiusTiles: number,
  alpha: number,
  pxPerTile = SURFACE_PX_PER_TILE,
): boolean => {
  if (!surface || !surface.base) return false
  const cx = tileX * pxPerTile
  const cy = tileY * pxPerTile
  const r = Math.ceil(radiusTiles * pxPerTile) + 2
  const sx = Math.max(0, Math.floor(cx - r))
  const sy = Math.max(0, Math.floor(cy - r))
  const sw = Math.min(surface.base.width - sx, r * 2)
  const sh = Math.min(surface.base.height - sy, r * 2)
  if (sw <= 0 || sh <= 0) return false

  surface.ctx.save()
  surface.ctx.beginPath()
  surface.ctx.arc(cx, cy, radiusTiles * pxPerTile, 0, Math.PI * 2)
  surface.ctx.clip()
  surface.ctx.globalAlpha = alpha
  surface.ctx.drawImage(surface.base, sx, sy, sw, sh, sx, sy, sw, sh)
  surface.ctx.restore()
  return true
}

const buildCarveColors = (
  wallHex: string | undefined,
  floorHex: string | undefined,
  lipHex: string | undefined,
): CarveBrushColors => ({
  wall: parseHexRgb(wallHex ?? '#8baede', [139, 174, 222]),
  floor: parseHexRgb(floorHex ?? '#c6ddf2', [198, 221, 242]),
  lip: parseHexRgb(lipHex ?? '#ffffff', [255, 255, 255]),
})

export {
  buildCarveColors,
  carveSurfaceSegment,
  createSurfaceCanvas,
  destroySurfaceCanvas,
  drawSurfaceSprites,
  fadeRatio,
  pressSurfaceStep,
  restoreSurfaceSpot,
}
export type { CarveBrushColors, DynamicSurfaceCanvas }

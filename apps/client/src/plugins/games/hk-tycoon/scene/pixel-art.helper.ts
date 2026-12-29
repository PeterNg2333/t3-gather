import Phaser from 'phaser'
import type { PieceId } from '../model/game.dto.ts'
import {
  AVENGERS_CENTERPIECE_RECTS,
  CENTERPIECE_RECTS,
  CENTERPIECE_SIZE,
  PIXEL_BUILDING_SPRITES,
  PIXEL_PALETTE,
  PIXEL_PIECE_SPRITES,
  type PixelBuildingKey,
  type PixelPieceKey,
  type PixelRect,
} from './pixel-art.catalog.ts'

const PIECE_TEXTURE_PREFIX = 'hk:piece:'

const drawPixelGrid = (
  grid: readonly string[],
  palette: Readonly<Record<string, string>>,
  scale = 2,
): HTMLCanvasElement => {
  const rows = grid.length
  const cols = grid[0]?.length ?? 1
  const canvas = document.createElement('canvas')
  canvas.width = cols * scale
  canvas.height = rows * scale
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  ctx.imageSmoothingEnabled = false
  for (let y = 0; y < rows; y += 1) {
    const line = grid[y] ?? ''
    for (let x = 0; x < line.length; x += 1) {
      const ch = line[x] ?? '.'
      if (ch === '.') continue
      const color = palette[ch]
      if (!color) continue
      ctx.fillStyle = color
      ctx.fillRect(x * scale, y * scale, scale, scale)
    }
  }
  return canvas
}

const buildRectCanvas = (rects: readonly PixelRect[]): HTMLCanvasElement => {
  const canvas = document.createElement('canvas')
  canvas.width = CENTERPIECE_SIZE.width
  canvas.height = CENTERPIECE_SIZE.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  ctx.imageSmoothingEnabled = false
  for (const rect of rects) {
    ctx.fillStyle = rect.color
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
  }
  return canvas
}

const buildCenterpieceCanvas = (): HTMLCanvasElement => buildRectCanvas(CENTERPIECE_RECTS)

const buildAvengersCenterpieceCanvas = (): HTMLCanvasElement =>
  buildRectCanvas(AVENGERS_CENTERPIECE_RECTS)

const addNearestCanvas = (scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement): void => {
  if (scene.textures.exists(key)) return
  const texture = scene.textures.addCanvas(key, canvas)
  texture?.setFilter(Phaser.Textures.FilterMode.NEAREST)
}

const registerPixelTextures = (scene: Phaser.Scene): void => {
  addNearestCanvas(scene, 'hk:centerpiece', buildCenterpieceCanvas())
  addNearestCanvas(scene, 'hk:avengers-centerpiece', buildAvengersCenterpieceCanvas())
  for (const [name, grid] of Object.entries(PIXEL_BUILDING_SPRITES)) {
    addNearestCanvas(scene, `hk:${name}`, drawPixelGrid(grid, PIXEL_PALETTE, 2))
  }
  for (const [piece, grid] of Object.entries(PIXEL_PIECE_SPRITES)) {
    addNearestCanvas(
      scene,
      `${PIECE_TEXTURE_PREFIX}${piece}`,
      drawPixelGrid(grid, PIXEL_PALETTE, 2),
    )
  }
}

const pieceDataUrlCache = new Map<PixelPieceKey, string>()
const buildingDataUrlCache = new Map<PixelBuildingKey, string>()

const pixelPieceDataUrl = (piece: Exclude<PieceId, 'avatar'>): string => {
  if (typeof document === 'undefined') return ''
  const cached = pieceDataUrlCache.get(piece)
  if (cached !== undefined) return cached
  const url = drawPixelGrid(PIXEL_PIECE_SPRITES[piece], PIXEL_PALETTE, 2).toDataURL()
  pieceDataUrlCache.set(piece, url)
  return url
}

const pixelBuildingDataUrl = (key: PixelBuildingKey): string => {
  if (typeof document === 'undefined') return ''
  const cached = buildingDataUrlCache.get(key)
  if (cached !== undefined) return cached
  const url = drawPixelGrid(PIXEL_BUILDING_SPRITES[key], PIXEL_PALETTE, 2).toDataURL()
  buildingDataUrlCache.set(key, url)
  return url
}

export {
  buildAvengersCenterpieceCanvas,
  buildCenterpieceCanvas,
  drawPixelGrid,
  pixelBuildingDataUrl,
  pixelPieceDataUrl,
  registerPixelTextures,
}

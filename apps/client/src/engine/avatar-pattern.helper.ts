import type Phaser from 'phaser'
import type { AvatarPattern, HexColor } from '@/shared/types.ts'

const drawPattern = (
  context: CanvasRenderingContext2D,
  size: number,
  pattern: Exclude<AvatarPattern, 'none'>,
  color: HexColor,
): void => {
  context.fillStyle = color
  context.globalAlpha = 0.35
  if (pattern === 'stripes') {
    for (let y = 0; y < size; y += 4) context.fillRect(0, y, size, 2)
    return
  }
  if (pattern === 'dots') {
    for (let y = 2; y < size; y += 4) for (let x = 2; x < size; x += 4) context.fillRect(x, y, 2, 2)
    return
  }
  const cell = 4
  for (let y = 0; y < size; y += cell) {
    const startX = (y / cell) % 2 === 0 ? 0 : cell
    for (let x = startX; x < size; x += cell * 2) context.fillRect(x, y, cell, cell)
  }
}

interface AvatarMask {
  image: CanvasImageSource
  width: number
  height: number
  rowHeight: number
  tint: number | null
  fill: boolean
}

const paintAvatarOverlay = (
  context: CanvasRenderingContext2D,
  mask: AvatarMask,
  pattern: HTMLCanvasElement | null,
): void => {
  const { image, width, height, tint, fill } = mask
  context.imageSmoothingEnabled = false
  if (tint !== null) {
    if (!fill) {
      context.drawImage(image, 0, 0, width, height)
      context.globalCompositeOperation = 'multiply'
    }
    context.fillStyle = '#' + tint.toString(16).padStart(6, '0')
    context.fillRect(0, 0, width, height)
  }
  if (pattern) {
    const repeat = context.createPattern(pattern, 'repeat')
    if (repeat) {
      context.globalCompositeOperation = 'source-over'
      context.fillStyle = repeat
      const rowHeight = Math.max(1, mask.rowHeight)
      const start = Math.round(rowHeight * 0.55)
      const length = Math.max(1, Math.round(rowHeight * 0.31))
      for (let y = start; y < height; y += rowHeight) context.fillRect(0, y, width, length)
    }
  }
  context.globalCompositeOperation = 'destination-in'
  context.drawImage(image, 0, 0, width, height)
}

const canMaskFrame = (frame: Phaser.Textures.Frame) =>
  Boolean(frame?.source?.image && frame.cutWidth > 0 && frame.cutHeight > 0)

const paintFrameOverlay = (
  canvas: HTMLCanvasElement,
  frame: Phaser.Textures.Frame,
  tile: HTMLCanvasElement | null,
  tint: number | null,
  fill: boolean,
): boolean => {
  const context = canvas.getContext('2d')
  if (!context) return false
  paintAvatarOverlay(
    context,
    {
      image: frame.source.image as CanvasImageSource,
      width: canvas.width,
      height: canvas.height,
      rowHeight: frame.cutHeight,
      tint,
      fill,
    },
    tile,
  )
  return true
}

const hashAvatarUrl = (value: string): string => {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

export { canMaskFrame, drawPattern, hashAvatarUrl, paintFrameOverlay }

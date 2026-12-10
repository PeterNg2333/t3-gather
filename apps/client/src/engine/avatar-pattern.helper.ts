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

const hashAvatarUrl = (value: string): string => {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

export { drawPattern, hashAvatarUrl }

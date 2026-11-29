import type { PeerStatus } from '@t3-gather/shared'

const STATUS_COLORS: Record<PeerStatus, string> = {
  online: '#10b981',
  coding: '#22d3ee',
  building: '#f59e0b',
  break: '#fb7185',
  dnd: '#ef4444',
}

const STATUS_LABELS: Record<PeerStatus, string> = {
  online: 'Online',
  coding: 'Coding',
  building: 'Building',
  break: 'Break',
  dnd: 'DND',
}

const imageCache = new Map<string, HTMLImageElement | 'error'>()
const imageListeners = new Set<() => void>()

const subscribeImageLoad = (listener: () => void): (() => void) => {
  imageListeners.add(listener)
  return () => imageListeners.delete(listener)
}

const loadCachedImage = (url: string | undefined): HTMLImageElement | null => {
  if (!url) return null
  const cached = imageCache.get(url)
  if (cached === 'error') return null
  if (cached) {
    return cached.complete && cached.naturalWidth > 0 ? cached : null
  }
  if (typeof Image === 'undefined') return null
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = () => {
    for (const listener of imageListeners) listener()
  }
  img.onerror = () => imageCache.set(url, 'error')
  img.src = url
  imageCache.set(url, img)
  return img.complete && img.naturalWidth > 0 ? img : null
}

const roundRectPath = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) => {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

export { loadCachedImage, roundRectPath, STATUS_COLORS, STATUS_LABELS, subscribeImageLoad }

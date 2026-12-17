import type { Facing } from '@/shared/types.ts'
import {
  MODULAR_BOTTOM_COLORS,
  MODULAR_CLOTHING_COLORS,
  MODULAR_HAIR_COLORS,
  MODULAR_SKIN_TONES,
  type ModularAvatarConfig,
} from './modular-avatar.catalog.ts'
import { decodeModularAvatar, encodeModularAvatar } from './modular-avatar.helper.ts'
import { drawHairBack, drawHairFront } from './modular-avatar-hair.helper.ts'
import {
  drawAccessory,
  drawFace,
  drawHead,
  drawLegsAndShoes,
  drawTop,
} from './modular-avatar-outfit.helper.ts'
import { makeRamp, type PixelPen } from './modular-avatar-palette.helper.ts'

const MODULAR_SHEET = {
  frameWidth: 32,
  frameHeight: 48,
  columns: 3,
  rows: 4,
  width: 96,
  height: 192,
  facings: ['down', 'left', 'right', 'up'] as readonly Facing[],
  maxCachedFrames: 128,
} as const

type CanvasFactory = (width: number, height: number) => HTMLCanvasElement

const defaultCreateCanvas: CanvasFactory = (width, height) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

const frameUrlCache = new Map<string, string>()

const drawModularAvatarFrame = (
  ctx: CanvasRenderingContext2D,
  config: ModularAvatarConfig,
  facing: Facing,
  step: number,
  ox = 0,
  oy = 0,
): void => {
  const pen: PixelPen = { ctx, ox, oy, flipX: facing === 'left' }
  const skin = makeRamp(MODULAR_SKIN_TONES[config.skin]?.hex ?? MODULAR_SKIN_TONES[1].hex)
  const hair = makeRamp(MODULAR_HAIR_COLORS[config.hairColor]?.hex ?? MODULAR_HAIR_COLORS[0].hex)
  const top = makeRamp(
    MODULAR_CLOTHING_COLORS[config.topColor]?.hex ?? MODULAR_CLOTHING_COLORS[0].hex,
  )
  const bottom = makeRamp(
    MODULAR_BOTTOM_COLORS[config.bottomColor]?.hex ?? MODULAR_BOTTOM_COLORS[0].hex,
  )

  drawHairBack(pen, config.hair, hair, facing)
  drawLegsAndShoes(pen, config.bottom, bottom, skin, facing, step)
  drawTop(pen, config.top, top, skin, facing, step)
  drawHead(pen, skin, facing)
  drawFace(pen, config.face, skin, facing)
  drawHairFront(pen, config.hair, hair, facing)
  drawAccessory(pen, config.accessory, facing)
}

const renderModularSpriteCanvas = (
  config: ModularAvatarConfig,
  createCanvas: CanvasFactory = defaultCreateCanvas,
): HTMLCanvasElement | null => {
  const canvas = createCanvas(MODULAR_SHEET.width, MODULAR_SHEET.height)
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.imageSmoothingEnabled = false
  const total = MODULAR_SHEET.rows * MODULAR_SHEET.columns
  for (let index = 0; index < total; index += 1) {
    const row = Math.floor(index / MODULAR_SHEET.columns)
    const col = index % MODULAR_SHEET.columns
    drawModularAvatarFrame(
      ctx,
      config,
      MODULAR_SHEET.facings[row],
      col,
      col * MODULAR_SHEET.frameWidth,
      row * MODULAR_SHEET.frameHeight,
    )
  }
  return canvas
}

const renderModularFrameDataUrl = (
  presetIdOrConfig: string | ModularAvatarConfig,
  facing: Facing = 'down',
  step = 0,
  createCanvas: CanvasFactory = defaultCreateCanvas,
): string | null => {
  const config =
    typeof presetIdOrConfig === 'string' ? decodeModularAvatar(presetIdOrConfig) : presetIdOrConfig
  if (!config) return null
  const key = `${encodeModularAvatar(config)}:${facing}:${step}`
  const cached = frameUrlCache.get(key)
  if (cached) {
    frameUrlCache.delete(key)
    frameUrlCache.set(key, cached)
    return cached
  }
  if (createCanvas === defaultCreateCanvas && typeof document === 'undefined') return null
  const canvas = createCanvas(MODULAR_SHEET.frameWidth, MODULAR_SHEET.frameHeight)
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.imageSmoothingEnabled = false
  drawModularAvatarFrame(ctx, config, facing, step, 0, 0)
  const url = canvas.toDataURL('image/png')
  if (frameUrlCache.size >= MODULAR_SHEET.maxCachedFrames) {
    const oldest = frameUrlCache.keys().next().value
    if (oldest) frameUrlCache.delete(oldest)
  }
  frameUrlCache.set(key, url)
  return url
}

export {
  MODULAR_SHEET,
  drawModularAvatarFrame,
  renderModularFrameDataUrl,
  renderModularSpriteCanvas,
}

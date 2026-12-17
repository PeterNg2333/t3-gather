import type Phaser from 'phaser'
import { PHASER_CONSTANTS } from '@/engine/constants.ts'
import type { ResolvedAvatarVisual } from '@/engine/types.ts'
import {
  decodeModularAvatar,
  encodeModularAvatar,
  isModularAvatarId,
} from '@/shared/lobby/modular-avatar.helper.ts'
import {
  MODULAR_SHEET,
  renderModularSpriteCanvas,
} from '@/shared/lobby/modular-avatar-renderer.helper.ts'
import type { AvatarSpec } from '@/shared/types.ts'

const MAX_MODULAR_TEXTURES = 32
const ACTION_FRAMES = [0, 3, 6, 9] as const

const sceneTextureOrder = new WeakMap<Phaser.Textures.TextureManager, string[]>()

type CanvasFactory = (width: number, height: number) => HTMLCanvasElement

const touchOrder = (textures: Phaser.Textures.TextureManager, key: string): string[] => {
  let order = sceneTextureOrder.get(textures)
  if (!order) {
    order = []
    sceneTextureOrder.set(textures, order)
  }
  const existing = order.indexOf(key)
  if (existing >= 0) order.splice(existing, 1)
  order.push(key)
  return order
}

const removeTextureIfExists = (textures: Phaser.Textures.TextureManager, key: string): void => {
  if (textures.exists(key)) textures.remove(key)
}

const evictUnusedModularTextures = (
  scene: Phaser.Scene,
  order: string[],
  isKeyActive: (key: string) => boolean,
  maxTextures: number,
): void => {
  let cursor = 0
  while (order.length > maxTextures && cursor < order.length) {
    const candidate = order[cursor]
    if (isKeyActive(candidate)) {
      cursor += 1
      continue
    }
    order.splice(cursor, 1)
    removeTextureIfExists(scene.textures, candidate)
    for (const frame of ACTION_FRAMES) {
      removeTextureIfExists(scene.textures, `${candidate}:avatar-actions:${frame}`)
    }
  }
}

const ensureModularTexture = (
  scene: Phaser.Scene,
  presetId: string,
  options: {
    isKeyActive?: (key: string) => boolean
    createCanvas?: CanvasFactory
    maxTextures?: number
  } = {},
): string | null => {
  const config = decodeModularAvatar(presetId)
  if (!config) return null
  const key = `avatar-modular:${encodeModularAvatar(config)}`
  if (scene.textures.exists(key)) {
    touchOrder(scene.textures, key)
    return key
  }
  if (!options.createCanvas && typeof document === 'undefined') return null
  const canvas = renderModularSpriteCanvas(config, options.createCanvas)
  if (!canvas) return null
  const generated = scene.textures.addCanvas(key, canvas)
  if (!generated) return null
  const frameCount = MODULAR_SHEET.rows * MODULAR_SHEET.columns
  for (let index = 0; index < frameCount; index += 1) {
    const row = Math.floor(index / MODULAR_SHEET.columns)
    const col = index % MODULAR_SHEET.columns
    generated.add(
      index,
      0,
      col * MODULAR_SHEET.frameWidth,
      row * MODULAR_SHEET.frameHeight,
      MODULAR_SHEET.frameWidth,
      MODULAR_SHEET.frameHeight,
    )
  }
  generated.setFilter(PHASER_CONSTANTS.filterNearest as Phaser.Textures.FilterMode)
  const order = touchOrder(scene.textures, key)
  evictUnusedModularTextures(
    scene,
    order,
    options.isKeyActive ?? (() => false),
    options.maxTextures ?? MAX_MODULAR_TEXTURES,
  )
  return key
}

const resolveModularVisual = (
  scene: Phaser.Scene,
  spec: AvatarSpec,
  isKeyActive?: (key: string) => boolean,
): ResolvedAvatarVisual | null => {
  const texture = ensureModularTexture(scene, spec.presetId, { isKeyActive })
  if (!texture) return null
  return {
    visual: { texture },
    flipX: false,
    tintColor: spec.tint ? Number.parseInt(spec.tint.slice(1), 16) : null,
    pattern: spec.pattern ?? 'none',
  }
}

const hasBuiltInAvatar = (presetId: string, presets: Readonly<Record<string, unknown>>): boolean =>
  isModularAvatarId(presetId) || Boolean(presets[presetId] ?? presets.default)

export {
  MAX_MODULAR_TEXTURES,
  ensureModularTexture,
  evictUnusedModularTextures,
  hasBuiltInAvatar,
  isModularAvatarId,
  resolveModularVisual,
}

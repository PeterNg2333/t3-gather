import type Phaser from 'phaser'
import { AVATAR_PATTERNS, SHARED_PATTERNS } from '@/shared/constants.ts'
import { isHexColor } from '@/shared/helpers/index.ts'
import type { AvatarPattern, AvatarSpec, Facing, HexColor } from '@/shared/types.ts'
import { AssetLoader } from './asset-loader.ts'
import { PHASER_CONSTANTS } from './constants.ts'
import {
  ACTION_PATTERN,
  AVATAR_ACTIONS,
  avatarFramePose,
} from '@/shared/assets/action-pattern.helper.ts'
import type {
  AvatarDirections,
  AvatarImageMetadata,
  AvatarVisual,
  ResolvedAvatarVisual,
} from './types.ts'

const AVATAR_RULES = {
  defaultPresetId: 'default',
  defaultPattern: 'none' as AvatarPattern,
  allowedPatterns: new Set<string>(AVATAR_PATTERNS),
  allowedMimeTypes: new Set<string>(['image/png', 'image/webp', 'image/jpeg', 'image/svg+xml']),
  safeUrlPattern: /^(https:\/\/|\/|\.\/|data:image\/(png|webp|jpeg|svg\+xml);base64,)/i,
  maxUrlLength: 524_288,
  maxByteSize: 512 * 1024,
  minDimensionPx: 16,
  maxDimensionPx: 1024,
  patternSizePx: 16,
  patternTexturePrefix: 'avatar-pattern:',
  customTexturePrefix: 'avatar-custom:',
  defaultPatternColor: '#ffffff',
  events: {
    complete: 'complete',
    fileLoadError: 'loaderror',
  },
} as const

type CanvasFactory = (width: number, height: number) => HTMLCanvasElement

const textureUsers = new WeakMap<Phaser.Textures.TextureManager, Map<string, number>>()
const pendingImages = new WeakMap<Phaser.Scene, Map<string, Promise<string>>>()

const isSafeAvatarUrl = (candidate: unknown): candidate is string => {
  if (typeof candidate !== 'string') {
    return false
  }

  const trimmed = candidate.trim()
  if (trimmed.length === 0 || trimmed.length > AVATAR_RULES.maxUrlLength) {
    return false
  }

  return AVATAR_RULES.safeUrlPattern.test(trimmed)
}

const normalizeAvatarSpec = (input: unknown): AvatarSpec => {
  const record =
    typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}

  const presetId =
    typeof record.presetId === 'string' && SHARED_PATTERNS.assetKey.test(record.presetId)
      ? record.presetId
      : AVATAR_RULES.defaultPresetId

  const pattern =
    typeof record.pattern === 'string' && AVATAR_RULES.allowedPatterns.has(record.pattern)
      ? (record.pattern as AvatarPattern)
      : AVATAR_RULES.defaultPattern

  const normalized: AvatarSpec = { presetId, pattern }

  if (isSafeAvatarUrl(record.customImageUrl)) {
    normalized.customImageUrl = record.customImageUrl.trim()
  }
  if (isSafeAvatarUrl(record.customActionImageUrl))
    normalized.customActionImageUrl = record.customActionImageUrl.trim()
  for (const key of ['assetId', 'actionAssetId'] as const) {
    if (typeof record[key] === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(record[key]))
      normalized[key] = record[key]
  }

  if (typeof record.tint === 'string') {
    const lowercasedTint = record.tint.trim().toLowerCase()
    if (isHexColor(lowercasedTint)) {
      normalized.tint = lowercasedTint
    }
  }

  return normalized
}

const createDefaultCanvas: CanvasFactory = (width, height) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

class AvatarService {
  private readonly assetLoader: AssetLoader
  private readonly createCanvas: CanvasFactory

  constructor(assetLoader = new AssetLoader(), createCanvas: CanvasFactory = createDefaultCanvas) {
    this.assetLoader = assetLoader
    this.createCanvas = createCanvas
  }

  textureForAsset(assetKey: string, namespace: string): string {
    const resolved = this.assetLoader.resolveRef({ asset: assetKey }, namespace)
    if (!('texture' in resolved)) throw new Error('AvatarService: expected image asset')
    return resolved.texture
  }

  validateImage(metadata: AvatarImageMetadata): string[] {
    const problems: string[] = []

    if (!AVATAR_RULES.allowedMimeTypes.has(metadata.mimeType.toLowerCase())) {
      problems.push(`unsupported image type "${metadata.mimeType}"`)
    }

    if (metadata.byteSize <= 0 || metadata.byteSize > AVATAR_RULES.maxByteSize) {
      problems.push(`image size must be between 1 and ${AVATAR_RULES.maxByteSize} bytes`)
    }

    if (!this.isDimensionInRange(metadata.width) || !this.isDimensionInRange(metadata.height)) {
      problems.push(
        `dimensions must be integers between ${AVATAR_RULES.minDimensionPx} and ${AVATAR_RULES.maxDimensionPx} px`,
      )
    }

    problems.push(...this.validateSpriteSheetFrames(metadata))
    return problems
  }

  resolveVisual(
    inputSpec: AvatarSpec,
    presets: Readonly<Record<string, AvatarVisual>>,
    namespace: string,
    facing: Facing,
  ): ResolvedAvatarVisual {
    const spec = normalizeAvatarSpec(inputSpec)
    const preset = presets[spec.presetId] ?? presets[AVATAR_RULES.defaultPresetId]
    if (!preset) {
      throw new Error(`AvatarService: missing default preset "${AVATAR_RULES.defaultPresetId}"`)
    }

    const tintColor = spec.tint ? Number.parseInt(spec.tint.slice(1), 16) : null
    const pattern = spec.pattern ?? AVATAR_RULES.defaultPattern

    if (this.isDirectionalVisual(preset)) {
      return {
        visual: this.assetLoader.resolveRef(preset[facing], namespace),
        flipX: false,
        tintColor,
        pattern,
      }
    }

    return {
      visual: this.assetLoader.resolveRef(preset, namespace),
      flipX: facing === 'left',
      tintColor,
      pattern,
    }
  }

  loadCustomImage(scene: Phaser.Scene, url: string): Promise<string> {
    if (!isSafeAvatarUrl(url)) {
      return Promise.reject(new Error('AvatarService: custom image URL is not allowed'))
    }

    const normalizedUrl = url.trim()
    const textureKey = `${AVATAR_RULES.customTexturePrefix}${this.hashString(normalizedUrl)}`
    this.retainTexture(scene, textureKey)
    if (scene.textures.exists(textureKey)) {
      return Promise.resolve(textureKey)
    }

    let pending = pendingImages.get(scene)
    if (!pending) {
      pending = new Map()
      pendingImages.set(scene, pending)
    }
    let load = pending.get(textureKey)
    if (!load) {
      load = this.loadImage(scene, textureKey, normalizedUrl).finally(() => {
        pending.delete(textureKey)
      })
      pending.set(textureKey, load)
    }
    return load.catch((error: unknown) => {
      this.releaseTexture(scene, textureKey)
      throw error
    })
  }

  retainTexture(scene: Phaser.Scene, key: string): void {
    let users = textureUsers.get(scene.textures)
    if (!users) {
      users = new Map()
      textureUsers.set(scene.textures, users)
    }
    users.set(key, (users.get(key) ?? 0) + 1)
  }

  releaseTexture(scene: Phaser.Scene, key: string): void {
    const users = textureUsers.get(scene.textures)
    const count = users?.get(key)
    if (!users || count === undefined) return
    if (count > 1) {
      users.set(key, count - 1)
      return
    }
    users.delete(key)
    if (scene.textures.exists(key)) scene.textures.remove(key)
  }

  private loadImage(scene: Phaser.Scene, textureKey: string, url: string): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      let failed = false

      const cleanup = (): void => {
        scene.load.off(AVATAR_RULES.events.fileLoadError, onFileError)
        scene.load.off(AVATAR_RULES.events.complete, onComplete)
        scene.events.off('shutdown', onShutdown)
        scene.events.off('destroy', onShutdown)
      }

      const onShutdown = (): void => {
        cleanup()
        reject(new Error('AvatarService: scene closed before image loaded'))
      }

      const onFileError = (file: Phaser.Loader.File): void => {
        if (file.key === textureKey) {
          failed = true
        }
      }

      const onComplete = (): void => {
        cleanup()
        if (failed || !scene.textures.exists(textureKey)) {
          reject(new Error('AvatarService: failed to load custom image'))
          return
        }
        resolve(textureKey)
      }

      scene.load.image(textureKey, url)
      scene.load.on(AVATAR_RULES.events.fileLoadError, onFileError)
      scene.load.on(AVATAR_RULES.events.complete, onComplete)
      scene.events.once('shutdown', onShutdown)
      scene.events.once('destroy', onShutdown)
      scene.load.start()
    })
  }

  loadActionSheet(scene: Phaser.Scene, url: string): Promise<string> {
    return this.loadCustomImage(scene, url).then((key) => {
      try {
        const texture = scene.textures.get(key)
        const image = texture.getSourceImage()
        if (image.width !== ACTION_PATTERN.width || image.height !== ACTION_PATTERN.height)
          throw new Error('Avatar action sheet must be 256 × 320 pixels.')
        this.addActionFrames(texture)
        return key
      } catch (error) {
        this.releaseTexture(scene, key)
        throw error
      }
    })
  }

  ensureDefaultActionSheet(
    scene: Phaser.Scene,
    sourceKey: string,
    sourceFrame: string | number = 0,
  ): string | null {
    const key = `${sourceKey}:avatar-actions:${sourceFrame}`
    if (scene.textures.exists(key)) return key
    if (!scene.textures.exists(sourceKey)) return null
    const texture = scene.textures.get(sourceKey)
    const frame = texture.get(sourceFrame)
    if (!frame?.source?.image || !frame.cutWidth || !frame.cutHeight) return null
    const canvas = this.createCanvas(ACTION_PATTERN.width, ACTION_PATTERN.height)
    const context = canvas.getContext('2d')
    if (!context) return null
    context.imageSmoothingEnabled = false
    const scale = Math.min(32 / frame.cutWidth, 48 / frame.cutHeight)
    for (const [row, action] of AVATAR_ACTIONS.entries()) {
      for (let column = 0; column < ACTION_PATTERN.columns; column++) {
        const pose = avatarFramePose(action, column)
        context.save()
        context.beginPath()
        context.rect(column * 64, row * 64, 64, 64)
        context.clip()
        context.translate(column * 64 + 32 + pose.x, row * 64 + 58 + pose.y)
        context.rotate((pose.angle * Math.PI) / 180)
        context.scale(1, pose.scaleY)
        context.drawImage(
          frame.source.image as CanvasImageSource,
          frame.cutX,
          frame.cutY,
          frame.cutWidth,
          frame.cutHeight,
          (-frame.cutWidth * scale) / 2,
          -frame.cutHeight * scale,
          frame.cutWidth * scale,
          frame.cutHeight * scale,
        )
        if (action === 'farm') {
          context.fillStyle = '#56b6cb'
          context.fillRect(10, -18, 12, 9)
          context.fillRect(20, -16, 6, 3)
          context.fillStyle = '#b7e6f4'
          context.fillRect(25, -10 + column * 2, 2, 3)
        }
        if (action === 'interact' || action === 'celebrate') {
          context.fillStyle = action === 'interact' ? '#f397af' : '#ffe384'
          context.fillRect(-23 + column * 3, -42, 4, 4)
          context.fillRect(18 - column * 2, -50, 3, 3)
        }
        context.restore()
      }
    }
    const generated = scene.textures.addCanvas(key, canvas)
    if (!generated) return null
    this.addActionFrames(generated)
    generated.setFilter(PHASER_CONSTANTS.filterNearest as Phaser.Textures.FilterMode)
    return key
  }

  private addActionFrames(texture: Phaser.Textures.Texture): void {
    for (let row = 0; row < ACTION_PATTERN.rows; row++) {
      for (let column = 0; column < ACTION_PATTERN.columns; column++) {
        const frame = row * ACTION_PATTERN.columns + column
        if (!texture.has(String(frame)))
          texture.add(String(frame), 0, column * 64, row * 64, 64, 64)
      }
    }
  }

  ensurePatternOverlay(
    scene: Phaser.Scene,
    pattern: AvatarPattern,
    accentColor: HexColor = AVATAR_RULES.defaultPatternColor,
  ): string | null {
    if (pattern === 'none') {
      return null
    }

    const normalizedColor = isHexColor(accentColor) ? accentColor : AVATAR_RULES.defaultPatternColor
    const textureKey = `${AVATAR_RULES.patternTexturePrefix}${pattern}:${normalizedColor}`
    if (scene.textures.exists(textureKey)) {
      return textureKey
    }

    const size = AVATAR_RULES.patternSizePx
    const canvas = this.createCanvas(size, size)
    const context = canvas.getContext('2d')
    if (!context) {
      throw new Error('AvatarService: could not acquire 2D canvas context')
    }

    this.drawPattern(context, size, pattern, normalizedColor)

    const texture = scene.textures.addCanvas(textureKey, canvas)
    if (!texture) {
      throw new Error(`AvatarService: failed to register pattern texture "${textureKey}"`)
    }

    texture.setFilter(PHASER_CONSTANTS.filterNearest as Phaser.Textures.FilterMode)
    return textureKey
  }

  applyToSprite(
    sprite: Phaser.GameObjects.Sprite,
    resolved: ResolvedAvatarVisual,
    isMoving: boolean,
  ): void {
    if ('animation' in resolved.visual) {
      if (isMoving) {
        sprite.play(resolved.visual.animation, true)
      } else {
        sprite.anims.stop()
      }
    } else {
      if (sprite.anims.isPlaying) sprite.anims.stop()
      sprite.setTexture(resolved.visual.texture, resolved.visual.frame)
    }

    sprite.setFlipX(resolved.flipX)

    if (resolved.tintColor !== null) {
      sprite.setTint(resolved.tintColor)
    } else {
      sprite.clearTint()
    }
  }

  private isDimensionInRange(value: number): boolean {
    return (
      Number.isInteger(value) &&
      value >= AVATAR_RULES.minDimensionPx &&
      value <= AVATAR_RULES.maxDimensionPx
    )
  }

  private validateSpriteSheetFrames(metadata: AvatarImageMetadata): string[] {
    const hasFrameWidth = metadata.frameWidth !== undefined
    const hasFrameHeight = metadata.frameHeight !== undefined
    if (!hasFrameWidth && !hasFrameHeight) {
      return []
    }

    if (!hasFrameWidth || !hasFrameHeight) {
      return ['spritesheet requires both frameWidth and frameHeight']
    }

    const frameWidth = metadata.frameWidth as number
    const frameHeight = metadata.frameHeight as number
    if (!this.isDimensionInRange(frameWidth) || !this.isDimensionInRange(frameHeight)) {
      return [
        `frame size must be integers between ${AVATAR_RULES.minDimensionPx} and ${AVATAR_RULES.maxDimensionPx} px`,
      ]
    }

    if (metadata.width % frameWidth !== 0 || metadata.height % frameHeight !== 0) {
      return ['image dimensions must be divisible by frameWidth and frameHeight']
    }

    return []
  }

  private isDirectionalVisual(visual: AvatarVisual): visual is AvatarDirections {
    return 'down' in visual && 'up' in visual && 'left' in visual && 'right' in visual
  }

  private drawPattern(
    context: CanvasRenderingContext2D,
    size: number,
    pattern: Exclude<AvatarPattern, 'none'>,
    color: HexColor,
  ): void {
    context.fillStyle = color
    context.globalAlpha = 0.35

    if (pattern === 'stripes') {
      this.drawStripesPattern(context, size)
      return
    }

    if (pattern === 'dots') {
      this.drawDotsPattern(context, size)
      return
    }

    this.drawCheckPattern(context, size)
  }

  private drawStripesPattern(context: CanvasRenderingContext2D, size: number): void {
    for (let y = 0; y < size; y += 4) {
      context.fillRect(0, y, size, 2)
    }
  }

  private drawDotsPattern(context: CanvasRenderingContext2D, size: number): void {
    for (let y = 2; y < size; y += 4) {
      for (let x = 2; x < size; x += 4) {
        context.fillRect(x, y, 2, 2)
      }
    }
  }

  private drawCheckPattern(context: CanvasRenderingContext2D, size: number): void {
    const cell = 4
    for (let y = 0; y < size; y += cell) {
      const startX = (y / cell) % 2 === 0 ? 0 : cell
      for (let x = startX; x < size; x += cell * 2) {
        context.fillRect(x, y, cell, cell)
      }
    }
  }

  private hashString(value: string): string {
    let hash = 2166136261
    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index)
      hash = Math.imul(hash, 16777619)
    }
    return (hash >>> 0).toString(36)
  }
}

export { AvatarService, normalizeAvatarSpec }

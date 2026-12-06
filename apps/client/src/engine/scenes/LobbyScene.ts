import Phaser from 'phaser'
import { AssetLoader } from '@/engine/asset-loader.ts'
import { AvatarService } from '@/engine/avatar.ts'
import type { LobbyEntity, LobbySceneConfig } from '@/engine/types.ts'
import type { AssetRef } from '@/shared/assets/manifest.dto.ts'
import { clamp } from '@/shared/helpers/index.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'
import { ThemeResolver } from '@/shared/lobby/theme.resolver.ts'
import { LobbyEntityLayer } from './lobby-entity.layer.ts'

const LOBBY_SCENE_CONFIG = {
  sceneKey: 'lobby',
  defaultTileSize: 32,
  maxDeltaMs: 100,
  defaultBackground: '#101820',
  namespacePrefix: 'theme:',
  shutdownEvent: 'shutdown',
  depth: {
    tiles: 0,
    portals: 1,
  },
} as const

class LobbyScene extends Phaser.Scene {
  private readonly config: LobbySceneConfig
  private readonly tileSize: number
  private readonly assetLoader: AssetLoader
  private readonly themeResolver: ThemeResolver
  private readonly avatarService: AvatarService

  private activeTheme: LobbyTheme
  private activeNamespace: string
  private themeSequence = 1
  private themeSwitchCounter = 0

  private tileLayer: Phaser.GameObjects.RenderTexture | null = null
  private entityLayer: LobbyEntityLayer | null = null
  private animatedTileSprites: Phaser.GameObjects.Sprite[] = []
  private portalSprites: Phaser.GameObjects.Sprite[] = []

  private latestEntities: readonly LobbyEntity[] = []
  private isReady = false
  private isShutdown = false

  constructor(
    config: LobbySceneConfig,
    assetLoader = new AssetLoader(),
    themeResolver = new ThemeResolver(),
    avatarService = new AvatarService(assetLoader),
  ) {
    super({ key: LOBBY_SCENE_CONFIG.sceneKey })
    this.config = config
    this.tileSize = config.tileSize ?? LOBBY_SCENE_CONFIG.defaultTileSize
    this.assetLoader = assetLoader
    this.themeResolver = themeResolver
    this.avatarService = avatarService

    this.activeTheme = this.resolveTheme(config.theme)
    this.activeNamespace = this.nextNamespace()
  }

  preload(): void {
    this.assetLoader.queueManifest(this, this.activeTheme.manifest, {
      namespace: this.activeNamespace,
    })
  }

  create(): void {
    this.isReady = true
    this.isShutdown = false

    this.assetLoader.createAnimations(this, this.activeTheme.manifest, {
      namespace: this.activeNamespace,
    })

    const mapWidthPx = this.config.world.width * this.tileSize
    const mapHeightPx = this.config.world.height * this.tileSize

    this.cameras.main.setBounds(0, 0, mapWidthPx, mapHeightPx)
    this.cameras.main.setRoundPixels(true)

    this.tileLayer = this.add
      .renderTexture(0, 0, mapWidthPx, mapHeightPx)
      .setOrigin(0, 0)
      .setDepth(LOBBY_SCENE_CONFIG.depth.tiles)

    this.entityLayer = new LobbyEntityLayer(
      this,
      this.tileSize,
      this.avatarService,
      this.config.avatarPresets,
    )

    this.applyThemeVisuals()
    this.entityLayer.sync(this.latestEntities, this.activeNamespace)
    this.events.once(LOBBY_SCENE_CONFIG.shutdownEvent, () => this.handleShutdown())
  }

  update(_time: number, deltaMs: number): void {
    const clampedDelta = clamp(deltaMs, 0, LOBBY_SCENE_CONFIG.maxDeltaMs)
    this.config.onFrame?.(clampedDelta)
  }

  setEntities(entities: readonly LobbyEntity[]): void {
    this.latestEntities = entities
    if (!this.isReady || !this.entityLayer) {
      return
    }
    this.entityLayer.sync(entities, this.activeNamespace)
  }

  async setTheme(nextTheme: LobbyTheme): Promise<void> {
    const requestId = this.themeSwitchCounter + 1
    this.themeSwitchCounter = requestId

    const resolvedTheme = this.resolveTheme(nextTheme)
    const nextNamespace = this.nextNamespace()

    await this.assetLoader.loadManifestNow(this, resolvedTheme.manifest, {
      namespace: nextNamespace,
    })

    if (this.isShutdown || this.themeSwitchCounter !== requestId) {
      this.assetLoader.unloadNamespace(this, nextNamespace)
      return
    }

    const previousNamespace = this.activeNamespace
    this.assetLoader.createAnimations(this, resolvedTheme.manifest, {
      namespace: nextNamespace,
    })

    this.activeTheme = resolvedTheme
    this.activeNamespace = nextNamespace

    if (this.isReady) {
      this.applyThemeVisuals()
      this.entityLayer?.sync(this.latestEntities, this.activeNamespace)
    }

    this.assetLoader.unloadNamespace(this, previousNamespace)
  }

  private resolveTheme(candidateTheme: LobbyTheme): LobbyTheme {
    const resolved = this.themeResolver.resolve(candidateTheme, this.config.fallbackTheme)
    if (resolved.fallbacks.length > 0) {
      this.config.onThemeFallback?.(resolved.fallbacks)
    }
    return resolved.theme
  }

  private nextNamespace(): string {
    const namespace = `${LOBBY_SCENE_CONFIG.namespacePrefix}${this.themeSequence}`
    this.themeSequence += 1
    return namespace
  }

  private applyThemeVisuals(): void {
    const backgroundColor = this.activeTheme.background ?? LOBBY_SCENE_CONFIG.defaultBackground
    this.cameras.main.setBackgroundColor(backgroundColor)

    this.rebuildTileLayer()
    this.rebuildPortals()
    this.entityLayer?.setNameTagStyle(this.activeTheme.nameTag)
  }

  private rebuildTileLayer(): void {
    if (!this.tileLayer) {
      return
    }

    this.destroySpriteList(this.animatedTileSprites)
    this.tileLayer.clear()

    const { width, height } = this.config.world
    for (let tileY = 0; tileY < height; tileY += 1) {
      this.renderTileRow(tileY, width)
    }

    this.tileLayer.render()
  }

  private renderTileRow(tileY: number, width: number): void {
    for (let tileX = 0; tileX < width; tileX += 1) {
      const tileKind = this.config.world.tileAt(tileX, tileY)
      const tileSource = tileKind === 'wall' ? this.activeTheme.wall : this.activeTheme.floor
      const selectedRef = this.pickTileVariant(tileSource, tileX, tileY)
      this.placeTileVisual(selectedRef, tileX, tileY)
    }
  }

  private placeTileVisual(reference: AssetRef, tileX: number, tileY: number): void {
    const resolved = this.assetLoader.resolveRef(reference, this.activeNamespace)
    const centerX = (tileX + 0.5) * this.tileSize
    const centerY = (tileY + 0.5) * this.tileSize

    if ('animation' in resolved) {
      const sprite = this.add
        .sprite(centerX, centerY, '')
        .setDisplaySize(this.tileSize, this.tileSize)
        .setDepth(LOBBY_SCENE_CONFIG.depth.tiles)
      sprite.play(resolved.animation)
      this.animatedTileSprites.push(sprite)
      return
    }

    const scale = this.computeStampScale(resolved.texture, resolved.frame)
    this.tileLayer?.stamp(resolved.texture, resolved.frame, centerX, centerY, {
      originX: 0.5,
      originY: 0.5,
      scaleX: scale.scaleX,
      scaleY: scale.scaleY,
    })
  }

  private computeStampScale(
    textureKey: string,
    frameKey?: string | number,
  ): { scaleX: number; scaleY: number } {
    if (!this.textures.exists(textureKey)) {
      return { scaleX: 1, scaleY: 1 }
    }

    const frame = this.textures.get(textureKey).get(frameKey)
    const scaleX = frame.width > 0 ? this.tileSize / frame.width : 1
    const scaleY = frame.height > 0 ? this.tileSize / frame.height : 1
    return { scaleX, scaleY }
  }

  private rebuildPortals(): void {
    this.destroySpriteList(this.portalSprites)

    const resolvedPortal = this.assetLoader.resolveRef(
      this.activeTheme.portal,
      this.activeNamespace,
    )

    for (const portal of this.config.world.portals) {
      for (const tile of portal.tiles) {
        this.spawnPortalSprite(resolvedPortal, tile.x, tile.y)
      }
    }
  }

  private spawnPortalSprite(
    resolved: ReturnType<AssetLoader['resolveRef']>,
    tileX: number,
    tileY: number,
  ): void {
    const centerX = (tileX + 0.5) * this.tileSize
    const centerY = (tileY + 0.5) * this.tileSize
    const textureKey = 'animation' in resolved ? '' : resolved.texture
    const frameKey = 'animation' in resolved ? undefined : resolved.frame

    const sprite = this.add
      .sprite(centerX, centerY, textureKey, frameKey)
      .setDisplaySize(this.tileSize, this.tileSize)
      .setDepth(LOBBY_SCENE_CONFIG.depth.portals)

    if ('animation' in resolved) {
      sprite.play(resolved.animation)
    }

    this.portalSprites.push(sprite)
  }

  private pickTileVariant(source: AssetRef | AssetRef[], tileX: number, tileY: number): AssetRef {
    if (!Array.isArray(source)) {
      return source
    }
    const hash = Math.imul(tileX, 73_856_093) ^ Math.imul(tileY, 19_349_663)
    const variantIndex = (hash >>> 0) % source.length
    return source[variantIndex]
  }

  private destroySpriteList(sprites: Phaser.GameObjects.Sprite[]): void {
    for (const sprite of sprites) {
      sprite.destroy()
    }
    sprites.length = 0
  }

  private handleShutdown(): void {
    this.isReady = false
    this.isShutdown = true

    this.destroySpriteList(this.animatedTileSprites)
    this.destroySpriteList(this.portalSprites)

    this.entityLayer?.destroy()
    this.entityLayer = null

    this.tileLayer?.destroy()
    this.tileLayer = null

    this.assetLoader.unloadNamespace(this, this.activeNamespace)
  }
}

export { LobbyScene }

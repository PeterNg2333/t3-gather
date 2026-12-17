import Phaser from 'phaser'
import { AssetLoader } from '@/engine/asset-loader.ts'
import { AvatarService } from '@/engine/avatar.ts'
import type {
  FootVoteOverlay,
  FxPlayOptions,
  LobbyEntity,
  LobbySceneConfig,
  ProjectileLaunch,
  TilePoint,
} from '@/engine/types.ts'
import type { EffectSpec } from '@/shared/lobby/fx/fx.types.ts'
import { LOBBY_FALLBACK } from '@/shared/constants.ts'
import { clamp } from '@/shared/helpers/index.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'
import { ThemeResolver } from '@/shared/lobby/theme.resolver.ts'
import type { ProjectileKind } from '@/shared/types.ts'
import { LobbyAmbientLayer } from './lobby-ambient.layer.ts'
import { LobbyDecorLayer } from './lobby-decor.layer.ts'
import { LobbyFxLayer } from './lobby-fx.layer.ts'
import { LobbyEntityLayer } from './lobby-entity.layer.ts'
import { LOBBY_LAYOUT, worldToTile } from './lobby-layout.helper.ts'
import { LobbyProjectileLayer } from './lobby-projectile.layer.ts'
import type { CombatLabel } from '@/shared/lobby/skill/combat-text.helper.ts'
import type { StatusBadge } from '@/shared/lobby/skill/skill-status.helper.ts'
import { LobbyCombatLayer } from './lobby-combat.layer.ts'
import { LobbyReactionLayer } from './lobby-reaction.layer.ts'
import { LobbyTileLayer } from './lobby-tile.layer.ts'
import { lobbyCameraZoom, lobbyFollowLerp } from './lobby-camera.helper.ts'

const LOBBY_SCENE_CONFIG = {
  sceneKey: 'lobby',
  defaultTileSize: 32,
  maxDeltaMs: 100,
  defaultBackground: '#101820',
  namespacePrefix: 'theme:',
  events: {
    shutdown: 'shutdown',
    pointerDown: 'pointerdown',
    resize: 'resize',
  },
} as const

interface LobbyLayers {
  tiles: LobbyTileLayer
  decor: LobbyDecorLayer
  ambient: LobbyAmbientLayer
  reactions: LobbyReactionLayer
  entities: LobbyEntityLayer
  projectiles: LobbyProjectileLayer
  fx: LobbyFxLayer
  combat: LobbyCombatLayer
}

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

  private layers: LobbyLayers | null = null
  private latestEntities: readonly LobbyEntity[] = []
  private pendingFootVoteZones: FootVoteOverlay | null = null
  private pendingPortalBadges: Readonly<Record<string, string>> = {}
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
    this.isShutdown = false
    this.assetLoader.createAnimations(this, this.activeTheme.manifest, {
      namespace: this.activeNamespace,
    })
    this.cameras.main.setRoundPixels(true)

    const { world } = this.config
    const reactions = new LobbyReactionLayer(this, this.tileSize)
    this.layers = {
      tiles: new LobbyTileLayer(this, world, this.tileSize, this.assetLoader),
      decor: new LobbyDecorLayer(this, world, this.tileSize, this.assetLoader),
      ambient: new LobbyAmbientLayer(this, world, this.tileSize),
      reactions,
      entities: new LobbyEntityLayer(
        this,
        this.tileSize,
        this.avatarService,
        reactions,
        this.assetLoader,
        this.config.getPersonalAppearance,
        this.config.onEntityInterest,
      ),
      projectiles: new LobbyProjectileLayer(this, world, this.tileSize, this.assetLoader),
      fx: new LobbyFxLayer(this, this.tileSize, (x, y) => world.isWalkable(x, y)),
      combat: new LobbyCombatLayer(this, this.tileSize),
    }

    this.applyThemeVisuals(this.layers)
    if (this.pendingFootVoteZones) {
      this.layers.decor.setFootVoteZones(this.pendingFootVoteZones)
    }
    if (Object.keys(this.pendingPortalBadges).length > 0) {
      this.layers.decor.setPortalBadges(this.pendingPortalBadges)
    }
    this.layers.entities.sync(this.latestEntities, this.activeNamespace)

    this.input.on(LOBBY_SCENE_CONFIG.events.pointerDown, this.handlePointerDown)
    this.scale.on(LOBBY_SCENE_CONFIG.events.resize, this.fitCamera)
    this.game.renderer.on(Phaser.Renderer.Events.RESTORE_WEBGL, this.redrawTilesAfterRestore)
    this.events.once(LOBBY_SCENE_CONFIG.events.shutdown, () => this.handleShutdown())
  }

  update(_time: number, deltaMs: number): void {
    const clampedDelta = clamp(deltaMs, 0, LOBBY_SCENE_CONFIG.maxDeltaMs)
    this.config.onFrame?.(clampedDelta)

    const layers = this.layers
    if (!layers) {
      return
    }

    if (layers.projectiles.activeCount > 0) {
      const targets = this.latestEntities.map((entity) => ({
        id: entity.id,
        x: entity.motion.px,
        y: entity.motion.py,
      }))
      layers.projectiles.update(
        clampedDelta,
        targets,
        this.config.onProjectileHit,
        (from, to, kind, impacted) => layers.ambient.handleProjectile(from, to, kind, impacted),
      )
    }
    const floorEffects = this.activeTheme.environment?.floorEffects
    for (const entity of this.latestEntities) {
      const tileX = Math.round(entity.motion.px)
      const tileY = Math.round(entity.motion.py)
      const floor = this.config.world.floorAt(tileX, tileY)
      if (!floor) continue
      const contact =
        floorEffects?.[floor]?.contactReaction ?? (floor === 'floor-river' ? 'wet' : undefined)
      if (contact && contact !== 'none') {
        layers.reactions.contact(entity.id, layers.entities.spriteOf(entity.id), contact)
      }
    }
    layers.decor.fitLabels(this.latestEntities.find((entity) => entity.isSelf)?.motion)
    layers.reactions.update()
    layers.ambient.update(clampedDelta, this.latestEntities)
    layers.entities.layout(this.activeNamespace)
    layers.combat.update((entityId) => layers.entities.headOf(entityId))
  }

  setEntities(entities: readonly LobbyEntity[]): void {
    this.latestEntities = entities
    this.layers?.entities.sync(entities, this.activeNamespace)
  }

  spawnProjectile(launch: ProjectileLaunch): void {
    this.layers?.projectiles.spawn(launch, this.activeTheme, this.activeNamespace)
  }

  playEffect(spec: EffectSpec, at: TilePoint, options?: FxPlayOptions): boolean {
    if (!this.layers) return false
    this.layers.fx.play(spec, at, options)
    return true
  }

  playReaction(entityId: string, kind: ProjectileKind): void {
    this.layers?.reactions.play(entityId, kind, this.layers.entities.spriteOf(entityId))
  }

  playConfetti(point: TilePoint): void {
    this.layers?.reactions.playConfetti(point)
  }

  playFloatingBadge(entityId: string, text: string, color?: string): void {
    this.layers?.entities.playFloatingBadge(entityId, text, color)
  }

  setFootVoteZones(active: FootVoteOverlay | null): void {
    this.pendingFootVoteZones = active
    this.layers?.decor.setFootVoteZones(active)
  }

  setPortalBadges(badges: Readonly<Record<string, string>>): void {
    this.pendingPortalBadges = badges
    this.layers?.decor.setPortalBadges(badges)
  }

  showDamage(entityId: string, label: CombatLabel, reduced: boolean): void {
    const layers = this.layers
    layers?.combat.damage(layers.entities.headOf(entityId), label, { reduced })
  }

  showBadges(entityId: string, badges: readonly StatusBadge[]): void {
    this.layers?.combat.badges(entityId, badges)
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

    if (this.layers) {
      this.applyThemeVisuals(this.layers)
      this.layers.entities.sync(this.latestEntities, this.activeNamespace)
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

  private applyThemeVisuals(layers: LobbyLayers): void {
    const theme = this.activeTheme
    const zoom = theme.zoom ?? LOBBY_FALLBACK.zoom
    this.cameras.main.setBackgroundColor(theme.background ?? LOBBY_SCENE_CONFIG.defaultBackground)

    layers.projectiles.clear()
    layers.reactions.clear()
    layers.fx.clear()
    layers.combat.clear()
    layers.tiles.render(theme, this.activeNamespace)
    layers.decor.render(theme, this.activeNamespace, zoom)
    layers.ambient.render(layers.decor.swayingSprites(), theme.environment, theme.chunks)
    this.config.onThemeApplied?.(theme)
    layers.entities.setTheme(
      { ...this.config.avatarPresets, ...theme.avatars },
      theme.nameTag,
      zoom,
      this.activeNamespace,
      theme.avatarActions,
      theme.appearancePackages,
      theme.appearanceAssets,
    )
    this.fitCamera()
  }

  private readonly fitCamera = (): void => {
    const camera = this.cameras.main
    const zoom = lobbyCameraZoom(
      camera.width,
      camera.height,
      this.activeTheme.zoom ?? LOBBY_FALLBACK.zoom,
    )
    const mapWidth = this.config.world.width * this.tileSize
    const wallHeight = this.activeTheme.wallHeight ?? LOBBY_LAYOUT.wall.heightTiles
    const topPadding = Math.ceil(
      Math.max(0, wallHeight + LOBBY_LAYOUT.wall.capTiles - 1) * this.tileSize,
    )
    const mapHeight = this.config.world.height * this.tileSize + topPadding
    const viewWidth = camera.width / zoom
    const viewHeight = camera.height / zoom

    camera.setZoom(zoom)
    camera.setLerp(lobbyFollowLerp(camera.height))
    camera.setBounds(
      Math.min(0, (mapWidth - viewWidth) / 2),
      -topPadding + Math.min(0, (mapHeight - viewHeight) / 2),
      Math.max(mapWidth, viewWidth),
      Math.max(mapHeight, viewHeight),
    )
    camera.centerOn(camera.midPoint.x, camera.midPoint.y)
  }

  private readonly handlePointerDown = (
    pointer: Phaser.Input.Pointer,
    over: Phaser.GameObjects.GameObject[] = [],
  ): void => {
    const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y)
    const point = worldToTile(worldPoint, this.tileSize)
    const sign = this.layers?.decor.signTarget(over)
    if (sign) this.config.onPointerDown?.(point, sign)
    else this.config.onPointerDown?.(point)
  }

  private readonly redrawTilesAfterRestore = (): void => {
    if (this.isShutdown || !this.layers) return
    this.layers.tiles.render(this.activeTheme, this.activeNamespace)
  }

  private handleShutdown(): void {
    this.isShutdown = true
    this.game.renderer.off(Phaser.Renderer.Events.RESTORE_WEBGL, this.redrawTilesAfterRestore)
    this.input.off(LOBBY_SCENE_CONFIG.events.pointerDown, this.handlePointerDown)
    this.scale.off(LOBBY_SCENE_CONFIG.events.resize, this.fitCamera)

    const layers = this.layers
    this.layers = null
    layers?.projectiles.clear()
    layers?.reactions.clear()
    layers?.fx.clear()
    layers?.combat.clear()
    layers?.entities.destroy()
    layers?.ambient.destroy()
    layers?.decor.destroy()
    layers?.tiles.destroy()

    this.assetLoader.unloadNamespace(this, this.activeNamespace)
  }
}

export { LobbyScene }

import type Phaser from 'phaser'
import type { AssetLoader } from '@/engine/asset-loader.ts'
import { advanceProjectile, launchProjectile } from '@/engine/projectile.helper.ts'
import type {
  FlightBlocker,
  FlightOutcome,
  ProjectileFlight,
  ProjectileTarget,
} from '@/engine/projectile.helper.ts'
import type { ProjectileLaunch, ResolvedAssetRef, TilePoint } from '@/engine/types.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'
import type { ProjectileKind } from '@/shared/types.ts'
import {
  addArtSprite,
  destroyAll,
  DRAWN_TEXTURES,
  ensureDrawnTexture,
  ensureSparkTexture,
  hexToNumber,
  retireLater,
} from './lobby-art.helper.ts'
import { artScale, LOBBY_LAYOUT, sortDepth, tileToWorld } from './lobby-layout.helper.ts'

const PROJECTILE_LAYER_CONFIG = {
  maxActive: 40,
  liftTiles: 0.45,
  colors: { fire: 0xff7a1a, water: 0x3ba7ff, snow: 0xdff4ff },
  glowSizePx: 24,
  ringSizePx: 32,
  trail: { frequencyMs: 30, lifespanMs: 220 },
  burst: { count: 14, lifespanMs: 340, speedMin: 30, speedMax: 120 },
  ringMs: 300,
  fadeMs: 160,
  impactTimeoutMs: 1500,
} as const

interface ActiveProjectile {
  launch: ProjectileLaunch
  flight: ProjectileFlight
  sprite: Phaser.GameObjects.Sprite
  trail: Phaser.GameObjects.Particles.ParticleEmitter
  color: number
  impact: ResolvedAssetRef | null
}

type HitListener = (
  entityId: string,
  kind: ProjectileKind,
  direction: TilePoint,
  launch?: ProjectileLaunch,
) => void

type StepListener = (
  from: TilePoint,
  to: TilePoint,
  kind: ProjectileKind,
  impacted: boolean,
) => void

class LobbyProjectileLayer {
  private readonly scene: Phaser.Scene
  private readonly world: FlightBlocker
  private readonly tileSize: number
  private readonly assetLoader: AssetLoader
  private readonly active: ActiveProjectile[] = []
  private readonly retired = new Set<Phaser.GameObjects.GameObject>()

  constructor(
    scene: Phaser.Scene,
    world: FlightBlocker,
    tileSize: number,
    assetLoader: AssetLoader,
  ) {
    this.scene = scene
    this.world = world
    this.tileSize = tileSize
    this.assetLoader = assetLoader
  }

  get activeCount(): number {
    return this.active.length
  }

  spawn(launch: ProjectileLaunch, theme: LobbyTheme, namespace: string): void {
    if (this.active.length >= PROJECTILE_LAYER_CONFIG.maxActive) {
      const oldest = this.active.shift()
      oldest?.sprite.destroy()
      oldest?.trail.destroy()
    }

    const flight = launchProjectile(launch)
    const art = theme.projectiles?.[launch.kind]
    const color = art ? hexToNumber(art.color) : PROJECTILE_LAYER_CONFIG.colors[launch.kind]
    const scale = artScale(this.tileSize)
    const position = this.toWorld(flight)
    const sprite = art
      ? addArtSprite(
          this.scene,
          this.assetLoader.resolveRef(art.asset, namespace),
          position.x,
          position.y,
        )
      : this.scene.add.sprite(position.x, position.y, this.ensureGlowTexture(color))
    sprite
      .setScale(scale)
      .setRotation((launch.angleDeg * Math.PI) / 180)
      .setDepth(this.depthOf(flight))

    const trail = this.scene.add.particles(0, 0, ensureSparkTexture(this.scene), {
      frequency: PROJECTILE_LAYER_CONFIG.trail.frequencyMs,
      lifespan: PROJECTILE_LAYER_CONFIG.trail.lifespanMs,
      scale: { start: 0.8 * scale, end: 0 },
      alpha: { start: 0.7, end: 0 },
      tint: color,
    })
    trail.startFollow(sprite)
    trail.setDepth(sprite.depth - LOBBY_LAYOUT.depth.overlayBias)

    const impact = art?.impact ? this.assetLoader.resolveRef(art.impact, namespace) : null
    this.active.push({ launch, flight, sprite, trail, color, impact })
  }

  update(
    deltaMs: number,
    targets: readonly ProjectileTarget[],
    onHit?: HitListener,
    onStep?: StepListener,
  ): void {
    for (const projectile of [...this.active]) {
      const from = { x: projectile.flight.x, y: projectile.flight.y }
      const outcome = advanceProjectile(projectile.flight, deltaMs, this.world, targets)
      const position = this.toWorld(projectile.flight)
      projectile.sprite
        .setPosition(position.x, position.y)
        .setDepth(this.depthOf(projectile.flight))
      onStep?.(
        from,
        { x: projectile.flight.x, y: projectile.flight.y },
        projectile.flight.kind,
        outcome.status === 'blocked' || outcome.status === 'hit',
      )
      if (outcome.status !== 'flying') {
        this.finish(projectile, outcome, onHit)
      }
    }
  }

  clear(): void {
    for (const projectile of this.active) {
      projectile.sprite.destroy()
      projectile.trail.destroy()
    }
    this.active.length = 0
    destroyAll(this.retired)
  }

  private finish(projectile: ActiveProjectile, outcome: FlightOutcome, onHit?: HitListener): void {
    this.active.splice(this.active.indexOf(projectile), 1)
    projectile.trail.stop()
    retireLater(
      this.scene,
      this.retired,
      projectile.trail,
      PROJECTILE_LAYER_CONFIG.trail.lifespanMs,
    )

    if (outcome.status === 'spent') {
      this.scene.tweens.add({
        targets: projectile.sprite,
        alpha: 0,
        scale: projectile.sprite.scale * 0.4,
        duration: PROJECTILE_LAYER_CONFIG.fadeMs,
      })
      retireLater(this.scene, this.retired, projectile.sprite, PROJECTILE_LAYER_CONFIG.fadeMs)
      return
    }

    projectile.sprite.destroy()
    this.playImpact(projectile)
    if (outcome.status === 'hit') {
      onHit?.(
        outcome.entityId,
        projectile.flight.kind,
        {
          x: projectile.flight.dirX,
          y: projectile.flight.dirY,
        },
        projectile.launch,
      )
    }
  }

  private playImpact(projectile: ActiveProjectile): void {
    const config = PROJECTILE_LAYER_CONFIG
    const scale = artScale(this.tileSize)
    const { x, y } = this.toWorld(projectile.flight)
    const depth = this.depthOf(projectile.flight) + LOBBY_LAYOUT.depth.effectBias

    if (projectile.impact) {
      const impact = projectile.impact
      const sprite =
        'animation' in impact
          ? this.scene.add
              .sprite(x, y, '')
              .play({ key: impact.animation, repeat: 0, hideOnComplete: true })
          : this.scene.add.sprite(x, y, impact.texture, impact.frame)
      sprite.setScale(scale).setDepth(depth)
      this.scene.tweens.add({
        targets: sprite,
        alpha: 0,
        delay: config.fadeMs,
        duration: config.fadeMs * 2,
      })
      retireLater(this.scene, this.retired, sprite, config.impactTimeoutMs)
      return
    }

    const burst = this.scene.add.particles(x, y, ensureSparkTexture(this.scene), {
      speed: { min: config.burst.speedMin * scale, max: config.burst.speedMax * scale },
      lifespan: config.burst.lifespanMs,
      scale: { start: scale, end: 0 },
      tint: projectile.color,
      emitting: false,
    })
    burst.setDepth(depth)
    burst.explode(config.burst.count)
    retireLater(this.scene, this.retired, burst, config.burst.lifespanMs)

    const ringKey = ensureDrawnTexture(
      this.scene,
      DRAWN_TEXTURES.ring,
      config.ringSizePx,
      config.ringSizePx,
      (graphics) => {
        graphics
          .lineStyle(3, 0xffffff, 1)
          .strokeCircle(config.ringSizePx / 2, config.ringSizePx / 2, config.ringSizePx / 2 - 3)
      },
    )
    const ring = this.scene.add
      .image(x, y, ringKey)
      .setTint(projectile.color)
      .setScale(0.3 * scale)
      .setDepth(depth)
    this.scene.tweens.add({
      targets: ring,
      scale: 1.4 * scale,
      alpha: 0,
      duration: config.ringMs,
      ease: 'Quad.easeOut',
    })
    retireLater(this.scene, this.retired, ring, config.ringMs)
  }

  private ensureGlowTexture(color: number): string {
    const size = PROJECTILE_LAYER_CONFIG.glowSizePx
    const center = size / 2
    const key = `${DRAWN_TEXTURES.projectilePrefix}${color.toString(16)}`
    return ensureDrawnTexture(this.scene, key, size, size, (graphics) => {
      graphics.fillStyle(color, 0.22).fillCircle(center, center, center)
      graphics.fillStyle(color, 0.5).fillCircle(center, center, center * 0.68)
      graphics.fillStyle(color, 1).fillCircle(center, center, center * 0.46)
      graphics.fillStyle(0xffffff, 0.9).fillCircle(center - 1, center - 1, center * 0.2)
    })
  }

  private toWorld(point: TilePoint): TilePoint {
    const world = tileToWorld(point, this.tileSize)
    return { x: world.x, y: world.y - PROJECTILE_LAYER_CONFIG.liftTiles * this.tileSize }
  }

  private depthOf(point: TilePoint): number {
    return sortDepth(point.y + 1) + LOBBY_LAYOUT.depth.projectileBias
  }
}

export { LobbyProjectileLayer }

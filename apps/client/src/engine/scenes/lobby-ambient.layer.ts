import { SEASON_ART, effectiveSeasonAt } from '@/shared/lobby/seasons.catalog.ts'
import type { LobbyEnvironment, LobbyFloorChunk } from '@/shared/lobby/theme.dto.ts'
import type { ProjectileKind } from '@/shared/types.ts'
import type Phaser from 'phaser'
import { LOBBY_AMBIENT_CONFIG as AMBIENT_CONFIG } from '@/engine/constants.ts'
import type { LobbyEntity, TilePoint, WorldMap } from '@/engine/types.ts'
import { ensureDrawnTexture } from './lobby-art.helper.ts'
import { LOBBY_LAYOUT } from './lobby-layout.helper.ts'
import { LobbyMeadowLayer } from './lobby-meadow.layer.ts'
import { isIndoorTile } from './lobby-surface-art.helper.ts'
import { LobbySurfaceLayer } from './lobby-surface.layer.ts'
import { LobbyWeatherLayer } from './lobby-weather.layer.ts'
import {
  createLandmarkGlows,
  createLandmarks,
  type LandmarkGlow,
} from './lobby-landmarks.helper.ts'

interface RustleMote {
  sprite: Phaser.GameObjects.Image
  flattened: Phaser.GameObjects.Image
  vx: number
  vy: number
  ageMs: number
  lifeMs: number
}

interface BreezeMote {
  sprite: Phaser.GameObjects.Image
  phase: number
  speed: number
  depthScale: number
}

class LobbyAmbientLayer {
  private readonly scene: Phaser.Scene
  private readonly world: WorldMap
  private readonly tileSize: number
  private environment: LobbyEnvironment = {}
  private meadow?: LobbyMeadowLayer
  private surface?: LobbySurfaceLayer
  private weather?: LobbyWeatherLayer
  private landmarks?: ReturnType<typeof createLandmarks>
  private readonly rustles: RustleMote[] = []
  private readonly breeze: BreezeMote[] = []
  private readonly glows: LandmarkGlow[] = []
  private readonly lastTiles = new Map<string, string>()
  private swaying: readonly Phaser.GameObjects.Sprite[] = []
  private rustleCursor = 0
  private elapsed = 0

  constructor(scene: Phaser.Scene, world: WorldMap, tileSize: number) {
    this.scene = scene
    this.world = world
    this.tileSize = tileSize
  }

  render(
    swayingSprites: readonly Phaser.GameObjects.Sprite[] = [],
    environment: LobbyEnvironment = {},
    chunks?: readonly LobbyFloorChunk[],
  ): void {
    this.destroy()
    this.environment = environment
    this.swaying = swayingSprites
    for (const sprite of swayingSprites)
      sprite.setRenderNodeRole('BatchHandler', 'BatchHandlerQuadSingle')
    this.ensureTextures()
    if (environment.surface) {
      this.surface = new LobbySurfaceLayer(
        this.scene,
        this.world,
        this.tileSize,
        environment.surface,
        environment,
        chunks,
      )
    }
    if (!environment.hideMeadowBlades) {
      const surfaceLayer = this.surface
      this.meadow = new LobbyMeadowLayer(
        this.scene,
        this.world,
        this.tileSize,
        environment,
        surfaceLayer ? (x, y) => surfaceLayer.grassRevealAt(x, y) : undefined,
      )
    }
    this.landmarks = createLandmarks(this.scene, this.world.objects, this.tileSize, environment)
    this.glows.push(
      ...createLandmarkGlows(this.scene, this.world.objects, this.tileSize, environment),
    )
    if (environment.weather) {
      this.weather = new LobbyWeatherLayer(
        this.scene,
        this.world,
        this.tileSize,
        environment.weather,
      )
    } else {
      this.populateBreeze()
    }
    if (!environment.surface?.footprints?.enabled) {
      this.populateRustlePool()
    }
  }

  update(deltaMs: number, entities: readonly LobbyEntity[]): void {
    this.elapsed += deltaMs
    this.meadow?.update(deltaMs, entities)
    this.surface?.update(deltaMs, entities)
    this.landmarks?.update(deltaMs)
    if (!this.environment.surface?.footprints?.enabled) {
      this.updateFootsteps(entities)
      this.updateRustles(deltaMs)
    }
    if (this.weather) {
      this.weather.update(deltaMs)
    } else {
      this.updateBreeze(deltaMs)
    }
    this.updateGlowsAndCanopies(entities.find((entity) => entity.isSelf))
  }

  handleProjectile(from: TilePoint, to: TilePoint, kind: ProjectileKind, impacted: boolean): void {
    this.surface?.handleProjectile(from, to, kind, impacted)
  }

  destroy(): void {
    this.meadow?.destroy()
    this.meadow = undefined
    this.surface?.destroy()
    this.surface = undefined
    this.weather?.destroy()
    this.weather = undefined
    this.landmarks?.destroy()
    this.landmarks = undefined
    this.environment = {}
    for (const mote of this.rustles) {
      mote.sprite.destroy()
      mote.flattened.destroy()
    }
    for (const petal of this.breeze) petal.sprite.destroy()
    for (const glow of this.glows) glow.sprite.destroy()
    this.rustles.length = 0
    this.breeze.length = 0
    this.glows.length = 0
    this.lastTiles.clear()
    this.swaying = []
    this.rustleCursor = 0
  }

  private ensureTextures(): void {
    const { textures } = AMBIENT_CONFIG
    ensureDrawnTexture(this.scene, textures.mote, 8, 8, (graphics) => {
      graphics.fillStyle(0xffffff, 0.92).fillEllipse(4, 4, 6, 4)
    })
    ensureDrawnTexture(this.scene, textures.glow, 32, 32, (graphics) => {
      graphics.fillStyle(0xfef08a, 0.24).fillCircle(16, 16, 15)
      graphics.fillStyle(0xfde047, 0.36).fillCircle(16, 16, 9)
      graphics.fillStyle(0xfffbeb, 0.5).fillCircle(16, 16, 4)
    })
  }

  private populateBreeze(): void {
    const count = AMBIENT_CONFIG.breezeCount
    const widthPx = Math.max(1, this.world.width * this.tileSize)
    const heightPx = Math.max(1, this.world.height * this.tileSize)
    const depth = LOBBY_LAYOUT.depth.sortBase + this.world.height + 1
    for (let index = 0; index < count; index += 1) {
      const depthScale = 0.75 + (index % 3) * 0.18
      const sprite = this.scene.add
        .image(
          (index * 173 + 64) % widthPx,
          (index * 131 + 160) % heightPx,
          AMBIENT_CONFIG.textures.mote,
        )
        .setAlpha(0.55)
        .setScale(depthScale)
        .setDepth(depth)
      this.breeze.push({
        sprite,
        phase: index * 0.9,
        speed: 0.75 + (index % 4) * 0.2,
        depthScale,
      })
    }
  }

  private populateRustlePool(): void {
    const { rustlePoolSize, textures } = AMBIENT_CONFIG
    const key = ensureDrawnTexture(this.scene, 'lobby:pressed-grass', 64, 32, (art) => {
      art.fillStyle(0x344935, 0.18).fillEllipse(32, 18, 49, 18)
      for (let i = 0; i < 14; i++) {
        const x = 16 + ((i * 11) % 32)
        const y = 12 + ((i * 7) % 13)
        const dx = x < 32 ? -12 : 12
        art.fillStyle(i % 3 ? 0x455e2a : 0xfff5be, 0.54).fillTriangle(x, y, x, y + 3, x + dx, y - 4)
      }
    })
    for (let index = 0; index < rustlePoolSize; index += 1) {
      const sprite = this.scene.add
        .image(-100, -100, textures.mote)
        .setVisible(false)
        .setDepth(LOBBY_LAYOUT.depth.sortBase + this.world.height + 0.5)
      const flattened = this.scene.add
        .image(-100, -100, key)
        .setVisible(false)
        .setScale(this.tileSize / 64)
        .setDepth(LOBBY_LAYOUT.depth.decorBase - 0.3)
      this.rustles.push({ sprite, flattened, vx: 0, vy: 0, ageMs: 0, lifeMs: 0 })
    }
  }

  private emitRustle(worldX: number, worldY: number, direction: number, tint: number): void {
    if (this.rustles.length === 0) return
    const mote = this.rustles[this.rustleCursor % this.rustles.length]
    this.rustleCursor += 1
    mote.ageMs = 0
    mote.lifeMs = AMBIENT_CONFIG.rustleLifeMs
    mote.flattened.setPosition(worldX, worldY).setAlpha(1).setVisible(true)
    mote.vx = direction * (0.02 + (this.rustleCursor % 3) * 0.008)
    mote.vy = -(0.028 + (this.rustleCursor % 2) * 0.012)
    mote.sprite
      .setPosition(worldX, worldY)
      .setTint(tint)
      .setScale(0.85)
      .setAlpha(0.9)
      .setVisible(true)
  }

  private updateFootsteps(entities: readonly LobbyEntity[]): void {
    const seen = new Set<string>()
    for (const entity of entities) {
      seen.add(entity.id)
      const tileX = Math.round(entity.motion.px)
      const tileY = Math.round(entity.motion.py)
      const key = `${tileX},${tileY}`
      const previous = this.lastTiles.get(entity.id)
      this.lastTiles.set(entity.id, key)
      if (!previous || previous === key || !entity.motion.moving) continue
      const floor = this.world.floorAt(tileX, tileY)
      if (floor !== AMBIENT_CONFIG.meadowFloor && floor !== 'floor-lawn') continue
      const worldX = (tileX + 0.5) * this.tileSize
      const worldY = (tileY + 0.8) * this.tileSize
      const season = effectiveSeasonAt(
        tileX + 0.5,
        tileY + 0.5,
        this.environment.seasonMap,
        this.environment.seasonOverride,
      )
      this.emitRustle(
        worldX,
        worldY,
        entity.motion.facing === 'left' ? 1 : -1,
        SEASON_ART[season].shine,
      )
    }
    for (const id of this.lastTiles.keys()) {
      if (!seen.has(id)) this.lastTiles.delete(id)
    }
  }

  private updateRustles(deltaMs: number): void {
    for (const mote of this.rustles) {
      if (mote.lifeMs <= 0) continue
      mote.ageMs += deltaMs
      if (mote.ageMs >= mote.lifeMs) {
        mote.lifeMs = 0
        mote.sprite.setVisible(false)
        mote.flattened.setVisible(false)
        continue
      }
      const progress = mote.ageMs / mote.lifeMs
      mote.flattened.setAlpha(1 - progress * progress)
      mote.vy += 0.00009 * deltaMs
      mote.sprite.setPosition(mote.sprite.x + mote.vx * deltaMs, mote.sprite.y + mote.vy * deltaMs)
      mote.sprite.setAlpha(Math.max(0, 1 - progress)).setRotation(progress * 3.2)
    }
  }

  private updateBreeze(deltaMs: number): void {
    const widthPx = this.world.width * this.tileSize
    const heightPx = this.world.height * this.tileSize
    if (widthPx <= 0 || heightPx <= 0) return
    for (const [index, petal] of this.breeze.entries()) {
      const wave = Math.sin(this.elapsed * 0.0018 + petal.phase) * 0.006
      let nextX = petal.sprite.x + AMBIENT_CONFIG.breezeVx * petal.speed * deltaMs
      let nextY = petal.sprite.y + (AMBIENT_CONFIG.breezeVy * petal.speed + wave) * deltaMs
      if (nextX > widthPx) nextX -= widthPx
      if (nextY > heightPx) nextY -= heightPx
      const season = effectiveSeasonAt(
        nextX / this.tileSize,
        nextY / this.tileSize,
        this.environment.seasonMap,
        this.environment.seasonOverride,
      )
      const tints = SEASON_ART[season].flecks
      const tileX = Math.floor(nextX / this.tileSize)
      const tileY = Math.floor(nextY / this.tileSize)
      const tile = this.world.floorAt(tileX, tileY)
      petal.sprite
        .setTint(tints[index % tints.length])
        .setAlpha(!isIndoorTile(this.world, tileX, tileY) && tile !== null ? 0.55 : 0)
        .setPosition(nextX, nextY)
        .setRotation(Math.sin(this.elapsed * 0.002 + petal.phase) * 0.6)
    }
  }

  private updateGlowsAndCanopies(player?: LobbyEntity): void {
    for (const glow of this.glows) {
      const wave = Math.sin(this.elapsed * AMBIENT_CONFIG.glowSpeed + glow.phase)
      glow.sprite.setAlpha(glow.baseAlpha + wave * 0.11)
    }
    const feet = player ? (player.motion.py + 1) * this.tileSize : Infinity
    const center = player ? (player.motion.px + 0.5) * this.tileSize : Infinity
    this.swaying.forEach((sprite, index) => {
      const dx = sprite.displayWidth / 2 + this.tileSize * 0.35 - Math.abs(center - sprite.x)
      const dy = Math.min(sprite.y - feet, feet - sprite.y + sprite.displayHeight)
      const cover = dx > 0 && dy > 0 ? Math.min(1, (Math.min(dx, dy) * 2) / this.tileSize) : 0
      sprite.setAlpha(1 - 0.72 * cover)
      sprite.setRotation(
        Math.sin(this.elapsed * AMBIENT_CONFIG.canopySpeed + index * 1.7) *
          AMBIENT_CONFIG.canopyAngle,
      )
    })
  }
}

export { LobbyAmbientLayer }

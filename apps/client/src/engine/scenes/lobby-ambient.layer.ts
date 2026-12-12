import type Phaser from 'phaser'
import { LOBBY_AMBIENT_CONFIG as AMBIENT_CONFIG } from '@/engine/constants.ts'
import type { LobbyEntity, WorldMap } from '@/engine/types.ts'
import { ensureDrawnTexture } from './lobby-art.helper.ts'
import { LOBBY_LAYOUT, objectPlacement, sortDepth } from './lobby-layout.helper.ts'

interface GrassTuft {
  sprite: Phaser.GameObjects.Image
  tileX: number
  tileY: number
  phase: number
  boost: number
  direction: number
}

interface RustleMote {
  sprite: Phaser.GameObjects.Image
  vx: number
  vy: number
  ageMs: number
  lifeMs: number
}

interface BreezeMote {
  sprite: Phaser.GameObjects.Image
  phase: number
  speed: number
}

interface LandmarkGlow {
  sprite: Phaser.GameObjects.Image
  phase: number
  baseAlpha: number
}

class LobbyAmbientLayer {
  private readonly scene: Phaser.Scene
  private readonly world: WorldMap
  private readonly tileSize: number
  private readonly tufts: GrassTuft[] = []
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

  render(swayingSprites: readonly Phaser.GameObjects.Sprite[] = []): void {
    this.destroy()
    this.swaying = swayingSprites
    this.ensureTextures()
    this.populateTufts()
    this.populateLandmarkGlows()
    this.populateBreeze()
    this.populateRustlePool()
  }

  update(deltaMs: number, entities: readonly LobbyEntity[]): void {
    this.elapsed += deltaMs
    this.updateTufts(deltaMs, entities)
    this.updateFootsteps(entities)
    this.updateRustles(deltaMs)
    this.updateBreeze(deltaMs)
    this.updateGlowsAndCanopies()
  }

  destroy(): void {
    for (const tuft of this.tufts) tuft.sprite.destroy()
    for (const mote of this.rustles) mote.sprite.destroy()
    for (const petal of this.breeze) petal.sprite.destroy()
    for (const glow of this.glows) glow.sprite.destroy()
    this.tufts.length = 0
    this.rustles.length = 0
    this.breeze.length = 0
    this.glows.length = 0
    this.lastTiles.clear()
    this.swaying = []
    this.rustleCursor = 0
  }

  private ensureTextures(): void {
    const { textures } = AMBIENT_CONFIG
    ensureDrawnTexture(this.scene, textures.grass, 16, 14, (graphics) => {
      graphics.fillStyle(0x4d7c2d, 0.22).fillEllipse(8, 12, 12, 4)
      graphics.fillStyle(0x6da342).fillTriangle(5, 12, 2, 3, 7, 11)
      graphics.fillStyle(0x7fb84e).fillTriangle(8, 12, 8, 1, 10, 12)
      graphics.fillStyle(0x63993a).fillTriangle(11, 12, 14, 4, 9, 11)
    })
    ensureDrawnTexture(this.scene, textures.flower, 16, 14, (graphics) => {
      graphics.fillStyle(0x4d7c2d, 0.22).fillEllipse(8, 12, 12, 4)
      graphics.fillStyle(0x6da342).fillTriangle(5, 12, 3, 4, 7, 11)
      graphics.fillStyle(0x7fb84e).fillTriangle(8, 12, 8, 2, 10, 12)
      graphics.fillStyle(0x63993a).fillTriangle(11, 12, 13, 5, 9, 11)
      graphics.fillStyle(0xfffbeb).fillCircle(4, 5, 2)
      graphics.fillStyle(0xfbbf24).fillCircle(4, 5, 0.9)
      graphics.fillStyle(0xfef08a).fillCircle(12, 6, 1.8)
    })
    ensureDrawnTexture(this.scene, textures.mote, 8, 8, (graphics) => {
      graphics.fillStyle(0xffffff, 0.92).fillEllipse(4, 4, 6, 4)
    })
    ensureDrawnTexture(this.scene, textures.glow, 32, 32, (graphics) => {
      graphics.fillStyle(0xfef08a, 0.24).fillCircle(16, 16, 15)
      graphics.fillStyle(0xfde047, 0.36).fillCircle(16, 16, 9)
      graphics.fillStyle(0xfffbeb, 0.5).fillCircle(16, 16, 4)
    })
  }

  private populateTufts(): void {
    const blocked = this.occupiedTiles()
    const total = (this.world.height - 15) * Math.max(0, this.world.width - 4)
    for (let index = 0; index < total && this.tufts.length < AMBIENT_CONFIG.maxTufts; index += 1) {
      const span = this.world.width - 4
      this.tryAddTuft((index % span) + 2, Math.floor(index / span) + 14, blocked)
    }
  }

  private tryAddTuft(x: number, y: number, blocked: ReadonlySet<string>): void {
    if (!this.isOpenMeadow(x, y, blocked)) return
    const { hash, tuftSpacingModulo, flowerModulo, textures } = AMBIENT_CONFIG
    const seed = (Math.imul(x, hash.x) ^ Math.imul(y, hash.y)) >>> 0
    if (seed % tuftSpacingModulo !== 0) return
    const isFlower = (seed >>> 4) % flowerModulo === 0
    const worldX = (x + 0.5) * this.tileSize + (((seed >>> 8) % 11) - 5) * 1.4
    const worldY = (y + 0.92) * this.tileSize + (((seed >>> 12) % 7) - 3) * 1.2
    const sprite = this.scene.add
      .image(worldX, worldY, isFlower ? textures.flower : textures.grass)
      .setOrigin(0.5, 1)
      .setDepth(LOBBY_LAYOUT.depth.decorBase + 0.3 + y * LOBBY_LAYOUT.depth.decorPerTile)
    this.tufts.push({
      sprite,
      tileX: x,
      tileY: y,
      phase: (seed % 628) / 100,
      boost: 0,
      direction: 1,
    })
  }

  private occupiedTiles(): Set<string> {
    const blocked = new Set<string>()
    for (const object of this.world.objects) {
      for (let i = 0; i < object.w * object.h; i += 1) {
        blocked.add(`${object.x + (i % object.w)},${object.y + Math.floor(i / object.w)}`)
      }
    }
    for (const portal of this.world.portals) {
      for (const tile of portal.tiles) blocked.add(`${tile.x},${tile.y}`)
    }
    return blocked
  }

  private isOpenMeadow(x: number, y: number, blocked: ReadonlySet<string>): boolean {
    if (!this.world.isWalkable(x, y) || this.world.floorAt(x, y) !== AMBIENT_CONFIG.meadowFloor)
      return false
    if (blocked.has(`${x},${y}`)) return false
    return !AMBIENT_CONFIG.exclusionZones.some(
      (zone) => x >= zone.x0 && x <= zone.x1 && y >= zone.y0 && y <= zone.y1,
    )
  }

  private populateLandmarkGlows(): void {
    const { textures } = AMBIENT_CONFIG
    this.world.objects.forEach((object, index) => {
      if (object.asset !== 'treehouse' && object.asset !== 'plaza-fountain') return
      const placement = objectPlacement(object, this.tileSize)
      const isTreehouse = object.asset === 'treehouse'
      const glowX = isTreehouse ? placement.x + this.tileSize * 0.62 : placement.x
      const glowY = placement.y - this.tileSize * (isTreehouse ? 1.95 : 1.05)
      const baseAlpha = isTreehouse ? 0.34 : 0.2
      const sprite = this.scene.add
        .image(glowX, glowY, textures.glow)
        .setTint(isTreehouse ? 0xffd166 : 0xbae6fd)
        .setScale(isTreehouse ? 1.15 : 1.35)
        .setAlpha(baseAlpha)
        .setDepth(sortDepth(object.y + object.h) + LOBBY_LAYOUT.depth.overlayBias)
      this.glows.push({ sprite, phase: index * 1.3, baseAlpha })
    })
  }

  private populateBreeze(): void {
    const widthPx = Math.max(1, this.world.width * this.tileSize)
    const heightPx = Math.max(1, this.world.height * this.tileSize)
    const { breezeCount, petalTints, textures } = AMBIENT_CONFIG
    for (let index = 0; index < breezeCount; index += 1) {
      const sprite = this.scene.add
        .image((index * 173 + 64) % widthPx, (index * 131 + 160) % heightPx, textures.mote)
        .setTint(petalTints[index % petalTints.length])
        .setAlpha(0.55)
        .setScale(0.75 + (index % 3) * 0.18)
        .setDepth(LOBBY_LAYOUT.depth.sortBase + this.world.height + 1)
      this.breeze.push({ sprite, phase: index * 0.9, speed: 0.75 + (index % 4) * 0.2 })
    }
  }

  private populateRustlePool(): void {
    const { rustlePoolSize, textures } = AMBIENT_CONFIG
    for (let index = 0; index < rustlePoolSize; index += 1) {
      const sprite = this.scene.add
        .image(-100, -100, textures.mote)
        .setVisible(false)
        .setDepth(LOBBY_LAYOUT.depth.sortBase + this.world.height + 0.5)
      this.rustles.push({ sprite, vx: 0, vy: 0, ageMs: 0, lifeMs: 0 })
    }
  }

  private emitRustle(worldX: number, worldY: number, direction: number, tint: number): void {
    if (this.rustles.length === 0) return
    const mote = this.rustles[this.rustleCursor % this.rustles.length]
    this.rustleCursor += 1
    mote.ageMs = 0
    mote.lifeMs = AMBIENT_CONFIG.rustleLifeMs
    mote.vx = direction * (0.02 + (this.rustleCursor % 3) * 0.008)
    mote.vy = -(0.028 + (this.rustleCursor % 2) * 0.012)
    mote.sprite
      .setPosition(worldX, worldY)
      .setTint(tint)
      .setScale(0.85)
      .setAlpha(0.9)
      .setVisible(true)
  }

  private updateTufts(deltaMs: number, entities: readonly LobbyEntity[]): void {
    const { rustleDecayMs, swaySpeed, swayAngle, rustleBounce, rustleSquash } = AMBIENT_CONFIG
    for (const tuft of this.tufts) {
      if (tuft.boost > 0) tuft.boost = Math.max(0, tuft.boost - deltaMs / rustleDecayMs)
      this.brushTuft(tuft, entities)
      const sway = Math.sin(this.elapsed * swaySpeed + tuft.phase) * swayAngle
      tuft.sprite.setRotation(sway + tuft.boost * tuft.direction * rustleBounce)
      tuft.sprite.setScale(1 + tuft.boost * 0.14, 1 - tuft.boost * rustleSquash)
    }
  }

  private brushTuft(tuft: GrassTuft, entities: readonly LobbyEntity[]): void {
    const maxDistSq = AMBIENT_CONFIG.rustleRadiusTiles * AMBIENT_CONFIG.rustleRadiusTiles
    for (const entity of entities) {
      if (!entity.motion.moving) continue
      const dx = tuft.tileX - entity.motion.px
      const dy = tuft.tileY - entity.motion.py
      if (dx * dx + dy * dy > maxDistSq) continue
      if (tuft.boost < 0.25) {
        tuft.direction = dx >= 0 ? 1 : -1
        this.emitRustle(tuft.sprite.x, tuft.sprite.y - 6, tuft.direction, 0xbef264)
        this.emitRustle(tuft.sprite.x, tuft.sprite.y - 8, -tuft.direction, 0xfef08a)
      }
      tuft.boost = 1
    }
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
      if (this.world.floorAt(tileX, tileY) !== AMBIENT_CONFIG.meadowFloor) continue
      const worldX = (entity.motion.px + 0.5) * this.tileSize
      const worldY = (entity.motion.py + 0.92) * this.tileSize
      this.emitRustle(worldX, worldY, entity.motion.facing === 'left' ? 1 : -1, 0xd9f99d)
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
        continue
      }
      const progress = mote.ageMs / mote.lifeMs
      mote.vy += 0.00009 * deltaMs
      mote.sprite.setPosition(mote.sprite.x + mote.vx * deltaMs, mote.sprite.y + mote.vy * deltaMs)
      mote.sprite.setAlpha(Math.max(0, 1 - progress)).setRotation(progress * 3.2)
    }
  }

  private updateBreeze(deltaMs: number): void {
    const widthPx = this.world.width * this.tileSize
    const heightPx = this.world.height * this.tileSize
    if (widthPx <= 0 || heightPx <= 0) return
    for (const petal of this.breeze) {
      const wave = Math.sin(this.elapsed * 0.0018 + petal.phase) * 0.006
      let nextX = petal.sprite.x + AMBIENT_CONFIG.breezeVx * petal.speed * deltaMs
      let nextY = petal.sprite.y + (AMBIENT_CONFIG.breezeVy * petal.speed + wave) * deltaMs
      if (nextX > widthPx) nextX -= widthPx
      if (nextY > heightPx) nextY -= heightPx
      petal.sprite
        .setPosition(nextX, nextY)
        .setRotation(Math.sin(this.elapsed * 0.002 + petal.phase) * 0.6)
    }
  }

  private updateGlowsAndCanopies(): void {
    for (const glow of this.glows) {
      const wave = Math.sin(this.elapsed * AMBIENT_CONFIG.glowSpeed + glow.phase)
      glow.sprite.setAlpha(glow.baseAlpha + wave * 0.11)
    }
    this.swaying.forEach((sprite, index) => {
      sprite.setRotation(
        Math.sin(this.elapsed * AMBIENT_CONFIG.canopySpeed + index * 1.7) *
          AMBIENT_CONFIG.canopyAngle,
      )
    })
  }
}

export { LobbyAmbientLayer }

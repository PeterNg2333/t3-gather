import type Phaser from 'phaser'
import { LOBBY_SURFACE_CONFIG as SURFACE } from '@/engine/constants.ts'
import { LOBBY_LAYOUT } from './lobby-layout.helper.ts'
import { fadeRatio } from './lobby-surface-brush.helper.ts'

interface SurfacePuff {
  sprite: Phaser.GameObjects.Image
  vx: number
  vy: number
  ageMs: number
  lifeMs: number
  baseScale: number
  grow: number
}

interface SurfaceFootprint {
  sprite: Phaser.GameObjects.Image
  tileX: number
  tileY: number
  ageMs: number
  lifeMs: number
}

class SurfacePuffPool {
  private readonly puffs: SurfacePuff[] = []
  private readonly tileSize: number
  private cursor = 0

  constructor(scene: Phaser.Scene, worldHeight: number, tileSize: number) {
    this.tileSize = tileSize
    for (let i = 0; i < SURFACE.puffPoolSize; i += 1) {
      const sprite = scene.add
        .image(-100, -100, SURFACE.textures.puff)
        .setVisible(false)
        .setDepth(LOBBY_LAYOUT.depth.sortBase + worldHeight + 0.6)
      this.puffs.push({ sprite, vx: 0, vy: 0, ageMs: 0, lifeMs: 0, baseScale: 1, grow: 0 })
    }
  }

  emit(
    worldX: number,
    worldY: number,
    vx: number,
    vy: number,
    scale: number,
    grow: number,
    lifeMs: number,
    tint: number,
  ): void {
    if (this.puffs.length === 0) return
    const puff = this.puffs[this.cursor % this.puffs.length]
    this.cursor += 1
    puff.vx = vx
    puff.vy = vy
    puff.ageMs = 0
    puff.lifeMs = lifeMs
    puff.baseScale = (scale * this.tileSize) / 32
    puff.grow = grow
    puff.sprite
      .setPosition(worldX, worldY)
      .setTint(tint)
      .setScale(puff.baseScale)
      .setAlpha(0.76)
      .setVisible(true)
  }

  update(deltaMs: number): void {
    for (const puff of this.puffs) {
      if (puff.lifeMs <= 0) continue
      puff.ageMs += deltaMs
      if (puff.ageMs >= puff.lifeMs) {
        puff.lifeMs = 0
        puff.sprite.setVisible(false)
        continue
      }
      const progress = puff.ageMs / puff.lifeMs
      puff.sprite
        .setPosition(puff.sprite.x + puff.vx * deltaMs, puff.sprite.y + puff.vy * deltaMs)
        .setScale(puff.baseScale * (1 + progress * puff.grow))
        .setAlpha(Math.max(0, 0.76 * (1 - progress)))
    }
  }

  destroy(): void {
    for (const puff of this.puffs) puff.sprite.destroy()
    this.puffs.length = 0
    this.cursor = 0
  }
}

class SurfaceFootprintPool {
  private readonly items: SurfaceFootprint[] = []
  private readonly tileSize: number
  private cursor = 0

  constructor(scene: Phaser.Scene, tileSize: number, tint: number, enabled: boolean) {
    this.tileSize = tileSize
    if (!enabled) return
    for (let i = 0; i < SURFACE.footprintPoolSize; i += 1) {
      const sprite = scene.add
        .image(-100, -100, SURFACE.textures.footprint)
        .setTint(tint)
        .setVisible(false)
        .setDepth(LOBBY_LAYOUT.depth.decorBase - 0.25)
      this.items.push({ sprite, tileX: -10, tileY: -10, ageMs: 0, lifeMs: 0 })
    }
  }

  get active(): boolean {
    return this.items.length > 0
  }

  stamp(
    tileX: number,
    tileY: number,
    dirX: number,
    dirY: number,
    leftFoot: boolean,
  ): [number, number] {
    const side = leftFoot ? -1 : 1
    const footX = tileX + -dirY * SURFACE.footprintStrideOffset * side
    const footY = tileY + dirX * SURFACE.footprintStrideOffset * side
    const entry = this.items[this.cursor % this.items.length]
    this.cursor += 1
    entry.tileX = footX
    entry.tileY = footY
    entry.ageMs = 0
    entry.lifeMs = SURFACE.footprintLifeMs
    entry.sprite
      .setPosition(footX * this.tileSize, footY * this.tileSize)
      .setRotation(Math.atan2(dirY, dirX) + Math.PI / 2)
      .setScale(this.tileSize / 76)
      .setAlpha(SURFACE.footprintAlpha)
      .setVisible(true)
    return [footX, footY]
  }

  clearIn(tileX: number, tileY: number, radius: number): void {
    const radiusSq = radius * radius
    for (const item of this.items) {
      if (item.lifeMs <= 0) continue
      if ((item.tileX - tileX) ** 2 + (item.tileY - tileY) ** 2 <= radiusSq) {
        item.lifeMs = 0
        item.sprite.setVisible(false)
      }
    }
  }

  update(deltaMs: number): void {
    for (const item of this.items) {
      if (item.lifeMs <= 0) continue
      item.ageMs += deltaMs
      if (item.ageMs >= item.lifeMs) {
        item.lifeMs = 0
        item.sprite.setVisible(false)
        continue
      }
      item.sprite.setAlpha(
        SURFACE.footprintAlpha * fadeRatio(item.ageMs, item.lifeMs, SURFACE.footprintFadeStart),
      )
    }
  }

  destroy(): void {
    for (const item of this.items) item.sprite.destroy()
    this.items.length = 0
    this.cursor = 0
  }
}

export { SurfaceFootprintPool, SurfacePuffPool }

import type Phaser from 'phaser'
import { LOBBY_AMBIENT_CONFIG } from '@/engine/constants.ts'
import type { LobbyEntity, WorldMap } from '@/engine/types.ts'
import { sortDepth } from './lobby-layout.helper.ts'
import { MEADOW, meadowTextures } from './meadow-art.helper.ts'

interface GrassStrip {
  sprite: Phaser.GameObjects.Image
  x: number
  y: number
  height: number
  phase: number
  frame: number
  pressure: number
  lean: number
}

const grassAt = (world: WorldMap, x: number, y: number) =>
  world.floorAt(x, y) === LOBBY_AMBIENT_CONFIG.meadowFloor

const meadowHeight = (world: WorldMap, x: number, y: number) => {
  const roll = Math.sin(x * 0.59 + y * 0.48) * 0.16 + Math.cos(y * 0.93 - x * 0.48) * 0.13
  const verge = !grassAt(world, x, y - 1) || !grassAt(world, x - 1, y) || !grassAt(world, x + 1, y)
  return (verge ? 0.51 : 1.08) + roll
}

class LobbyMeadowLayer {
  private readonly cells = new Map<number, GrassStrip[]>()
  private elapsed = 0

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly world: WorldMap,
    private readonly size: number,
  ) {
    const { width, height } = world
    let textures: string[] | undefined
    for (let tile = 0; tile < width * height; tile++) {
      const x = tile % width
      const y = Math.floor(tile / width)
      if (!grassAt(world, x, y) || !world.isWalkable(x, y) || world.objectAt(x, y)) continue
      textures ??= meadowTextures(scene)
      const strips: GrassStrip[] = []
      const heightScale = meadowHeight(world, x, y)
      for (let row = 0; row < MEADOW.rows; row++) {
        const seed = (Math.imul(tile + 1, 0x9e3779b1) ^ Math.imul(y + row * 41, 0x45d9f3b)) >>> 0
        const px = x + 0.42 + ((seed >>> 14) % 17) / 100
        const py = y + (row + 0.12 + ((seed >>> 19) % 88) / 100) / MEADOW.rows
        const height = heightScale * (0.88 + ((seed >>> 6) % 24) / 100)
        const sprite = scene.add
          .image(px * size, py * size, textures[(seed >>> 9) % textures.length], 7)
          .setOrigin(0.5, 0.94)
          .setScale(size / 64, (height * size) / 64)
          .setDepth(sortDepth(py))
        strips.push({
          sprite,
          x: px,
          y: py,
          height,
          phase: px * 0.62 + py * 0.27 + Math.sin(py * 0.81) * 0.68,
          frame: 7,
          pressure: 0,
          lean: 0,
        })
      }
      this.cells.set(tile, strips)
    }
  }

  private press(actor: LobbyEntity, delta: number): void {
    const { px, py, facing, moving } = actor.motion
    const x = Math.round(px)
    const y = Math.round(py)
    if (!this.world.isInside(x, y) || !grassAt(this.world, x, y)) return
    const response = 1 - Math.exp(-delta / 46)
    for (let row = y - 1; row <= y + 1; row++) {
      for (let col = x - 1; col <= x + 1; col++) {
        const strips = this.cells.get(row * this.world.width + col)
        if (!strips) continue
        for (const strip of strips) {
          const dx = strip.x - px - 0.5
          const dy = strip.y - py - 0.94
          const weight = Math.max(0, 1 - dx * dx * 1.32 - dy * dy * 2.85)
          if (!weight) continue
          const side = Math.abs(dx) > 0.12 ? Math.sign(dx) : facing === 'left' ? -1 : 1
          const contact = weight * (moving ? 1 : 0.72) * Math.max(0.08, 1 - Math.max(0, dy) * 3.4)
          strip.pressure += Math.max(0, contact - strip.pressure) * response
          strip.lean += (side * weight - strip.lean) * response
        }
      }
    }
  }

  update(delta: number, entities: readonly LobbyEntity[]): void {
    this.elapsed += delta
    for (const actor of entities) this.press(actor, delta)
    const time = this.elapsed * 0.00165
    const view = this.scene.cameras.main.worldView
    const pad = this.size
    const release = Math.exp(-delta / 455)
    for (const strips of this.cells.values()) {
      const { x, y } = strips[0].sprite
      const visible =
        x >= view.x - pad &&
        x <= view.x + view.width + pad &&
        y >= view.y - pad &&
        y <= view.y + view.height + 2 * pad
      for (const strip of strips) {
        if (visible) this.sway(strip, time)
        strip.pressure *= release
        strip.lean *= release
      }
    }
  }

  private sway(strip: GrassStrip, time: number): void {
    const { phase, sprite, pressure, lean, height } = strip
    const crest = (0.5 + 0.5 * Math.sin(time - phase)) ** 3
    const ripple = Math.sin(time * 2.73 - phase * 2.2) * 0.18
    const wind = 0.04 + 0.55 * crest + ripple
    const frame = Math.round(7 + 7 * Math.max(-1, Math.min(1, wind * (1 - pressure) + lean)))
    if (frame !== strip.frame) {
      sprite.setFrame(frame)
      strip.frame = frame
    }
    const scale = this.size / 64
    sprite.setScale(scale, scale * height * (1 - 0.75 * pressure) * (1 - 0.12 * crest))
    sprite.setAlpha(Math.min(1, height + 0.12) * (0.84 + 0.16 * crest - pressure * 0.16))
  }

  destroy(): void {
    for (const strips of this.cells.values()) for (const strip of strips) strip.sprite.destroy()
    this.cells.clear()
  }
}
export { LobbyMeadowLayer }

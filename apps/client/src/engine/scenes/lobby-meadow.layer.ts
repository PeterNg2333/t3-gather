import { effectiveSeasonAt, type Season } from '@/shared/lobby/seasons.catalog.ts'
import type { LobbyEnvironment } from '@/shared/lobby/theme.dto.ts'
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
  pressedUntil: number
  lean: number
}

const leanSide = (dx: number, facing: string): number => {
  if (Math.abs(dx) > 0.12) return Math.sign(dx)
  return facing === 'left' ? -1 : 1
}

const grassAt = (world: WorldMap, x: number, y: number) =>
  world.floorAt(x, y) === LOBBY_AMBIENT_CONFIG.meadowFloor && world.isWalkable(x, y)

const meadowHeight = (world: WorldMap, x: number, y: number) => {
  const roll = Math.sin(x * 0.59 + y * 0.48) * 0.16 + Math.cos(y * 0.93 - x * 0.48) * 0.13
  const col = Math.floor(x)
  const row = Math.floor(y)
  const north = grassAt(world, col, row - 1) ? 1 : y - row
  const west = grassAt(world, col - 1, row) ? 1 : x - col
  const south = grassAt(world, col, row + 1) ? 1 : 1 - y + row
  const east = grassAt(world, col + 1, row) ? 1 : 1 - x + col
  const edge = Math.min(north, west, east, south + 0.2)
  return Math.max(0.18, 0.18 + edge * (0.92 + roll) + 0.1 * Math.sin(2.8 * x - 3.6 * y))
}

class LobbyMeadowLayer {
  private readonly cells = new Map<number, GrassStrip[]>()
  private elapsed = 0

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly world: WorldMap,
    private readonly size: number,
    environment?: LobbyEnvironment,
    private readonly visibilityAt?: (x: number, y: number) => number,
  ) {
    const { width, height } = world
    const palettes: Partial<Record<Season, string[]>> = {}
    for (let tile = 0; tile < width * height; tile++) {
      const x = tile % width
      const y = Math.floor(tile / width)
      if (!grassAt(world, x, y) || world.objectAt(x, y)) continue
      const season = effectiveSeasonAt(
        x + 0.5,
        y + 0.5,
        environment?.seasonMap,
        environment?.seasonOverride,
      )
      const textures = (palettes[season] ??= meadowTextures(scene, season))
      const rows = season === 'winter' ? 2 : MEADOW.rows
      const strips: GrassStrip[] = []
      for (let row = 0; row < rows; row++) {
        const seed = (Math.imul(x + 1, 0x9e3779b1) ^ Math.imul(y + row * 41, 0x45d9f3b)) >>> 0
        const px = x + 0.32 + ((seed >>> 14) % 37) / 100
        const py = y + (row + 0.12 + ((seed >>> 19) % 88) / 100) / rows
        const height =
          meadowHeight(world, px, py) *
          (0.84 + ((seed >>> 6) % 32) / 100) *
          (season === 'winter' ? 0.62 : 1)
        const sprite = scene.add
          .image(px * size, py * size, textures[(seed >>> 9) % textures.length], 7)
          .setOrigin(0.5, 0.94)
          .setScale(size / 64, (height * size) / 64)
          .setDepth(sortDepth(py))
        if (visibilityAt) sprite.setVisible(visibilityAt(px, py) > 0.02)
        strips.push({
          sprite,
          x: px,
          y: py,
          height,
          phase: px * 0.62 + py * 0.27 + Math.sin(py * 0.81) * 0.68,
          frame: 7,
          pressure: 0,
          pressedUntil: 0,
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
    if (!this.world.isInside(x, y)) return
    const response = 1 - Math.exp(-delta / 22)
    for (let row = Math.max(0, y - 1); row <= Math.min(y + 1, this.world.height - 1); row++) {
      for (let col = Math.max(0, x - 1); col <= Math.min(x + 1, this.world.width - 1); col++) {
        const strips = this.cells.get(row * this.world.width + col)
        if (!strips) continue
        for (const strip of strips) {
          const dx = strip.x - px - 0.5
          const dy = strip.y - py - 0.94
          const weight = Math.min(1, Math.max(0, 1.38 - dx * dx * 1.52 - dy * dy * 1.75))
          if (!weight) continue
          const side = leanSide(dx, facing)
          const contact = weight * (moving ? 1 : 0.84)
          if (contact > 0.55) strip.pressedUntil = this.elapsed + 220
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
    const release = Math.exp(-delta / 470)
    for (const strips of this.cells.values()) {
      const { x, y } = strips[0].sprite
      const visible =
        x >= view.x - pad &&
        x <= view.x + view.width + pad &&
        y >= view.y - pad &&
        y <= view.y + view.height + 2 * pad
      for (const strip of strips) {
        if (visible) this.sway(strip, time)
        if (this.elapsed > strip.pressedUntil) {
          strip.pressure *= release
          strip.lean *= release
        }
      }
    }
  }

  private sway(strip: GrassStrip, time: number): void {
    const { phase, sprite, pressure, lean, height } = strip
    const reveal = this.visibilityAt ? this.visibilityAt(strip.x, strip.y) : 1
    if (this.visibilityAt) {
      const visible = reveal > 0.02
      sprite.setVisible(visible)
      if (!visible) return
    }
    const crest = (0.5 + 0.5 * Math.sin(time - phase)) ** 3
    const ripple = Math.sin(time * 2.73 - phase * 2.2) * 0.18
    const wind = 0.04 + 0.55 * crest + ripple
    const frame = Math.round(7 + 7 * Math.max(-1, Math.min(1, wind * (1 - pressure) + lean)))
    if (frame !== strip.frame) {
      sprite.setFrame(frame)
      strip.frame = frame
    }
    const scale = this.size / 64
    sprite.setScale(
      scale * (1 + 0.14 * pressure),
      scale * height * (0.45 + 0.55 * reveal) * (1 - 0.9 * pressure) * (1 - 0.12 * crest),
    )
    sprite.setAlpha(Math.min(1, height + 0.12) * (0.84 + 0.16 * crest - pressure * 0.32) * reveal)
  }

  destroy(): void {
    for (const strips of this.cells.values()) for (const strip of strips) strip.sprite.destroy()
    this.cells.clear()
  }
}
export { LobbyMeadowLayer }

import type Phaser from 'phaser'
import { entityPlacement, LOBBY_LAYOUT } from '@/engine/scenes/lobby-layout.helper.ts'
import { REVIVE_MS, type ArenaFrame } from '@/shared/lobby/arena/arena-life.helper.ts'
import type { LobbyEntity } from '@/engine/types.ts'

type Ink = Phaser.GameObjects.Graphics

const SPARK = { gold: 0xffda71, amber: 0x965029, mint: 0x75ffe3, white: 0xfff9dc }
const TAU = Math.PI * 2

const glint = (ink: Ink, x: number, y: number, size: number, color: number, alpha: number) => {
  ink.fillStyle(color, alpha)
  ink.fillTriangle(x, y - size, x - size * 0.46, y, x + size * 0.46, y)
  ink.fillTriangle(x, y + size, x - size * 0.46, y, x + size * 0.46, y)
  ink.fillRect(x - size * 0.8, y - 0.65, size * 1.6, 1.3)
}

const drawLanding = (ink: Ink, x: number, y: number, elapsed: number) => {
  const impact = Math.min(1, Math.max(0, (elapsed - 210) / 390))
  if (impact > 0 && impact < 1) {
    ink.lineStyle(2, SPARK.white, 1 - impact)
    ink.strokeEllipse(x, y - 2, 30 + 34 * impact, 7 + 11 * impact)
  }
  const fade = Math.min(1, elapsed / 350)
  for (let index = 0; index < 3; index++) {
    const angle = (index / 3 + elapsed / 1850) * TAU
    const sx = x + Math.cos(angle) * 15
    const sy = y - 30 + Math.sin(angle) * 3
    const size = 3.3 + Math.sin(angle)
    glint(ink, sx, sy, size + 1.3, SPARK.amber, fade)
    glint(ink, sx, sy, size, SPARK.gold, fade)
  }
}

const drawRevival = (ink: Ink, x: number, y: number, elapsed: number) => {
  const t = Math.min(1, elapsed / REVIVE_MS)
  const spread = 1 - (1 - t) ** 3
  const alpha = Math.sin(Math.PI * t)
  ink.lineStyle(2.5, SPARK.mint, alpha)
  ink.strokeEllipse(x, y - 2, 24 + 40 * spread, 6 + 14 * spread)
  ink.lineStyle(1, SPARK.white, alpha)
  ink.strokeEllipse(x, y - 2, 20 + 35 * spread, 5 + 11 * spread)
  for (let index = 0; index < 8; index++) {
    const angle = (index / 8) * TAU
    const sx = x + Math.cos(angle) * (12 + 14 * spread)
    const sy = y + Math.sin(angle) * 7 - t * (index % 2 ? 52 : 34)
    glint(ink, sx, sy, 4.8 * alpha, index % 2 ? SPARK.white : SPARK.mint, alpha)
  }
}

class ArenaLifeLayer {
  private ink?: Ink

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly tileSize: number,
  ) {}

  update(actors: readonly LobbyEntity[]): void {
    this.ink?.clear()
    for (const { arenaFrame, motion } of actors) {
      if (!arenaFrame || arenaFrame.reduced) continue
      const { x, y } = entityPlacement({ x: motion.px, y: motion.py }, this.tileSize)
      this.draw(arenaFrame, x, y)
    }
  }

  private draw(frame: ArenaFrame, x: number, y: number): void {
    this.ink ??= this.scene.add.graphics().setDepth(LOBBY_LAYOUT.depth.nameTags - 1)
    if (frame.phase === 'down') drawLanding(this.ink, x, y, frame.elapsedMs)
    else drawRevival(this.ink, x, y, frame.elapsedMs)
  }

  destroy(): void {
    this.ink?.destroy()
    this.ink = undefined
  }
}

export { ArenaLifeLayer }

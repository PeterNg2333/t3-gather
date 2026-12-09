import type Phaser from 'phaser'
import { ensureDrawnTexture } from '@/engine/scenes/lobby-art.helper.ts'
import {
  fillPath,
  glowStroke,
  jagged,
  seeded,
  WHITE,
  type Graphics,
} from './fx-impact-sprite.helper.ts'

const STRIKE_SIZE = {
  shock: 128,
  beam: { width: 64, height: 24 },
  meteor: { width: 96, height: 40 },
  shard: { width: 24, height: 64 },
  cross: 128,
  cone: 128,
  claw: 64,
  blade: { width: 16, height: 64 },
  fissure: { width: 128, height: 24 },
} as const

const keyOf = (name: string): string => `fx:strike:${name}`

const square = (scene: Phaser.Scene, name: string, size: number, draw: (g: Graphics) => void) =>
  ensureDrawnTexture(scene, keyOf(name), size, size, draw)

const ensureShockTexture = (scene: Phaser.Scene): string =>
  square(scene, 'shock', STRIKE_SIZE.shock, (g) => {
    const center = STRIKE_SIZE.shock / 2
    for (let step = 0; step < 8; step += 1)
      g.lineStyle(3, WHITE, 0.08 + step * 0.11).strokeCircle(center, center, center - 26 + step * 3)
    g.lineStyle(2, WHITE, 1).strokeCircle(center, center, center - 3)
  })

const ensureBeamTexture = (scene: Phaser.Scene): string => {
  const { width, height } = STRIKE_SIZE.beam
  return ensureDrawnTexture(scene, keyOf('beam'), width, height, (g) => {
    for (let step = 0; step < 6; step += 1) {
      const band = (height / 2) * (1 - step / 6)
      g.fillStyle(WHITE, 0.14 + step * 0.1).fillRect(0, height / 2 - band, width, band * 2)
    }
  })
}

const ensureMeteorTexture = (scene: Phaser.Scene): string => {
  const { width, height } = STRIKE_SIZE.meteor
  return ensureDrawnTexture(scene, keyOf('meteor'), width, height, (g) => {
    const head = { x: width - height / 2, y: height / 2 }
    g.fillStyle(WHITE, 0.25)
    fillPath(g, [
      { x: 0, y: head.y },
      { x: head.x, y: 2 },
      { x: head.x, y: height - 2 },
    ])
    g.fillStyle(WHITE, 0.5)
    fillPath(g, [
      { x: width * 0.35, y: head.y },
      { x: head.x, y: 8 },
      { x: head.x, y: height - 8 },
    ])
    g.fillStyle(WHITE, 0.6).fillCircle(head.x, head.y, height / 2 - 2)
    g.fillStyle(WHITE, 1).fillCircle(head.x, head.y, height / 3)
  })
}

const ensureShardTexture = (scene: Phaser.Scene): string => {
  const { width, height } = STRIKE_SIZE.shard
  return ensureDrawnTexture(scene, keyOf('shard'), width, height, (g) => {
    g.fillStyle(WHITE, 0.55)
    fillPath(g, [
      { x: 0, y: height },
      { x: width / 2, y: 0 },
      { x: width, y: height },
    ])
    g.fillStyle(WHITE, 1)
    fillPath(g, [
      { x: width / 2 - 2, y: height },
      { x: width / 2, y: 6 },
      { x: width * 0.8, y: height },
    ])
  })
}

const ensureCrossTexture = (scene: Phaser.Scene): string =>
  square(scene, 'cross', STRIKE_SIZE.cross, (g) => {
    const size = STRIKE_SIZE.cross
    for (const [width, alpha] of [
      [22, 0.2],
      [12, 0.5],
      [4, 1],
    ] as const) {
      g.lineStyle(width, WHITE, alpha)
      g.lineBetween(8, 8, size - 8, size - 8)
      g.lineBetween(size - 8, 8, 8, size - 8)
    }
  })

const ensureConeTexture = (scene: Phaser.Scene): string =>
  square(scene, 'cone', STRIKE_SIZE.cone, (g) => {
    const size = STRIKE_SIZE.cone
    for (let step = 0; step < 6; step += 1) {
      const reach = size * (1 - step * 0.12)
      const spread = size * 0.42 * (1 - step * 0.1)
      g.fillStyle(WHITE, 0.12 + step * 0.06)
      fillPath(g, [
        { x: 0, y: size / 2 },
        { x: reach, y: size / 2 - spread },
        { x: reach, y: size / 2 + spread },
      ])
    }
    g.lineStyle(2, WHITE, 0.9).beginPath()
    g.arc(0, size / 2, size - 3, -0.4, 0.4).strokePath()
  })

const ensureClawTexture = (scene: Phaser.Scene): string =>
  square(scene, 'claw', STRIKE_SIZE.claw, (g) => {
    const size = STRIKE_SIZE.claw
    for (let mark = 0; mark < 3; mark += 1) {
      const offset = 14 + mark * 14
      const points = Array.from({ length: 9 }, (_, step) => {
        const share = step / 8
        return {
          x: offset + share * 14 - 7,
          y: 4 + share * (size - 8) + Math.sin(share * Math.PI) * -4,
        }
      })
      glowStroke(g, points, 3)
    }
  })

const ensureBladeTexture = (scene: Phaser.Scene): string => {
  const { width, height } = STRIKE_SIZE.blade
  return ensureDrawnTexture(scene, keyOf('blade'), width, height, (g) => {
    g.fillStyle(WHITE, 0.9).fillRect(width / 2 - 1, 0, 2, 12)
    g.fillStyle(WHITE, 1).fillRect(1, 12, width - 2, 4)
    g.fillStyle(WHITE, 0.85)
    fillPath(g, [
      { x: width / 2 - 4, y: 16 },
      { x: width / 2 + 4, y: 16 },
      { x: width / 2 + 3, y: height - 8 },
      { x: width / 2, y: height },
      { x: width / 2 - 3, y: height - 8 },
    ])
  })
}

const ensureFissureTexture = (scene: Phaser.Scene): string => {
  const { width, height } = STRIKE_SIZE.fissure
  return ensureDrawnTexture(scene, keyOf('fissure'), width, height, (g) => {
    const random = seeded(23)
    const line = jagged(random, { x: 0, y: height / 2 }, 0, width, 12).map((point) => ({
      x: point.x,
      y: Math.min(height - 3, Math.max(3, point.y)),
    }))
    glowStroke(g, line, 2.5)
  })
}

export {
  ensureBeamTexture,
  ensureBladeTexture,
  ensureClawTexture,
  ensureConeTexture,
  ensureCrossTexture,
  ensureFissureTexture,
  ensureMeteorTexture,
  ensureShardTexture,
  ensureShockTexture,
  STRIKE_SIZE,
}

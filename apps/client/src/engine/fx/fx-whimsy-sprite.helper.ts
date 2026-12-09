import type Phaser from 'phaser'
import { ensureDrawnTexture } from '@/engine/scenes/lobby-art.helper.ts'
import { fillPath, WHITE, type Graphics } from './fx-impact-sprite.helper.ts'

const WHIMSY_SIZE = {
  paper: { width: 10, height: 6 },
  arc: { width: 128, height: 64 },
  drop: { width: 6, height: 14 },
  streak: { width: 64, height: 6 },
  plus: 20,
  spot: { width: 64, height: 128 },
  block: 8,
  bubble: 20,
  note: { width: 18, height: 24 },
  coin: 18,
} as const

const keyOf = (name: string): string => `fx:whimsy:${name}`

const sized = (
  scene: Phaser.Scene,
  name: string,
  width: number,
  height: number,
  draw: (g: Graphics) => void,
): string => ensureDrawnTexture(scene, keyOf(name), width, height, draw)

const ensurePaperTexture = (scene: Phaser.Scene): string => {
  const { width, height } = WHIMSY_SIZE.paper
  return sized(scene, 'paper', width, height, (g) =>
    g.fillStyle(WHITE, 1).fillRect(0, 0, width, height),
  )
}

const ensureArcTexture = (scene: Phaser.Scene): string => {
  const { width, height } = WHIMSY_SIZE.arc
  return sized(scene, 'arc', width, height, (g) => {
    g.lineStyle(10, WHITE, 0.35).beginPath()
    g.arc(width / 2, height, height - 8, Math.PI, 0).strokePath()
    g.lineStyle(5, WHITE, 1).beginPath()
    g.arc(width / 2, height, height - 8, Math.PI, 0).strokePath()
  })
}

const ensureDropTexture = (scene: Phaser.Scene): string => {
  const { width, height } = WHIMSY_SIZE.drop
  return sized(scene, 'drop', width, height, (g) => {
    g.fillStyle(WHITE, 0.9)
    fillPath(g, [
      { x: width / 2, y: 0 },
      { x: width, y: height - width / 2 },
      { x: 0, y: height - width / 2 },
    ])
    g.fillCircle(width / 2, height - width / 2, width / 2)
  })
}

const ensureStreakTexture = (scene: Phaser.Scene): string => {
  const { width, height } = WHIMSY_SIZE.streak
  return sized(scene, 'streak', width, height, (g) => {
    for (let step = 0; step < 8; step += 1)
      g.fillStyle(WHITE, 0.1 + step * 0.11).fillRect(
        (step * width) / 8,
        1,
        width / 8 + 1,
        height - 2,
      )
  })
}

const ensurePlusTexture = (scene: Phaser.Scene): string =>
  sized(scene, 'plus', WHIMSY_SIZE.plus, WHIMSY_SIZE.plus, (g) => {
    const size = WHIMSY_SIZE.plus
    g.fillStyle(WHITE, 0.35).fillRect(size * 0.3, 0, size * 0.4, size)
    g.fillRect(0, size * 0.3, size, size * 0.4)
    g.fillStyle(WHITE, 1).fillRect(size * 0.38, 3, size * 0.24, size - 6)
    g.fillRect(3, size * 0.38, size - 6, size * 0.24)
  })

const ensureSpotTexture = (scene: Phaser.Scene): string => {
  const { width, height } = WHIMSY_SIZE.spot
  return sized(scene, 'spot', width, height, (g) => {
    for (let step = 0; step < 5; step += 1) {
      const inset = step * 5
      g.fillStyle(WHITE, 0.08 + step * 0.04)
      fillPath(g, [
        { x: width / 2 - 6 + inset / 4, y: 0 },
        { x: width / 2 + 6 - inset / 4, y: 0 },
        { x: width - inset, y: height },
        { x: inset, y: height },
      ])
    }
  })
}

const ensureBlockTexture = (scene: Phaser.Scene): string =>
  sized(scene, 'block', WHIMSY_SIZE.block, WHIMSY_SIZE.block, (g) =>
    g.fillStyle(WHITE, 1).fillRect(0, 0, WHIMSY_SIZE.block, WHIMSY_SIZE.block),
  )

const ensureBubbleTexture = (scene: Phaser.Scene): string =>
  sized(scene, 'bubble', WHIMSY_SIZE.bubble, WHIMSY_SIZE.bubble, (g) => {
    const center = WHIMSY_SIZE.bubble / 2
    g.fillStyle(WHITE, 0.15).fillCircle(center, center, center - 1)
    g.lineStyle(2, WHITE, 0.9).strokeCircle(center, center, center - 2)
    g.fillStyle(WHITE, 1).fillCircle(center - 3, center - 3, 2)
  })

const ensureNoteTexture = (scene: Phaser.Scene): string => {
  const { width, height } = WHIMSY_SIZE.note
  return sized(scene, 'note', width, height, (g) => {
    g.fillStyle(WHITE, 1).fillEllipse(6, height - 5, 11, 8)
    g.fillRect(10, 2, 2, height - 7)
    fillPath(g, [
      { x: 10, y: 2 },
      { x: width - 1, y: 7 },
      { x: width - 1, y: 11 },
      { x: 12, y: 6 },
    ])
  })
}

const ensureCoinTexture = (scene: Phaser.Scene): string =>
  sized(scene, 'coin', WHIMSY_SIZE.coin, WHIMSY_SIZE.coin, (g) => {
    const center = WHIMSY_SIZE.coin / 2
    g.fillStyle(WHITE, 0.85).fillCircle(center, center, center - 1)
    g.lineStyle(2, WHITE, 1).strokeCircle(center, center, center - 4)
    g.fillStyle(WHITE, 1).fillRect(center - 1, center - 4, 2, 8)
  })

export {
  ensureArcTexture,
  ensureBlockTexture,
  ensureBubbleTexture,
  ensureCoinTexture,
  ensureDropTexture,
  ensureNoteTexture,
  ensurePaperTexture,
  ensurePlusTexture,
  ensureSpotTexture,
  ensureStreakTexture,
  WHIMSY_SIZE,
}

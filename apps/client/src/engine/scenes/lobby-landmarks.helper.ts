import type Phaser from 'phaser'
import type { MapObject } from '@/engine/types.ts'
import { LOBBY_LAYOUT, objectPlacement } from '@/engine/scenes/lobby-layout.helper.ts'

type Art = Phaser.GameObjects.Graphics

const jetY = (t: number, time: number) =>
  -57 + 10 * t - 4 * (18 + 4 * Math.sin(time / 550 - t)) * t * (1 - t)

const spray = (art: Art, time: number) => {
  for (const side of [-1, 1]) {
    art.lineStyle(1.4, 0x9de7f4, 0.8).beginPath().moveTo(side, -57)
    for (let segment = 1; segment <= 10; segment++) {
      const t = segment / 10
      art.lineTo(side * (1 + t * 10), jetY(t, time))
    }
    art.strokePath()
    for (let i = 0; i < 7; i += 1) {
      const t = (time / 760 + i / 7) % 1
      const x = side * (1 + t * 10)
      const y = jetY(t, time)
      art.fillStyle(0x70dce8, 0.68).fillCircle(x, y, 1.55)
      art.fillStyle(0xf0ffff, 0.96).fillCircle(x - 0.3, y - 0.6, 0.86)
    }
    for (let i = 0; i < 5; i += 1) {
      const t = (time / 620 + i / 5) % 1
      const x = side * (8 + 11 * (2 * t - t * t))
      const y = -47 + 25 * t * t
      art.lineStyle(1.8, 0xa2f0f5, 0.86).lineBetween(x, y, x + side * (1 - t), y + 3 * t)
      art.fillStyle(0xffffff, 0.95).fillCircle(x, y, 0.85)
    }
    const t = (time / 840 + side * 0.14 + 1) % 1
    art.lineStyle(1.3, 0xe5ffff, 1 - t).strokeEllipse(side * 19, -22, 3 + 12 * t, 2 + 4 * t)
    art.lineStyle(1, 0xffffff, 1 - t).strokeEllipse(side * 8, -18, 2 + 6 * t, 2 + 2 * t)
  }
}

const smoke = (art: Art, time: number) => {
  for (let i = 0; i < 5; i += 1) {
    const t = (time / 3200 + i / 5) % 1
    const x = 11 * t + t * Math.sin(time / 460 + i * 1.25) * 4
    art.fillStyle(0xfff9e7, (1 - t) * 0.43).fillCircle(x, -22 * t, 1.5 + 4.5 * t)
  }
}

const createLandmarks = (scene: Phaser.Scene, objects: readonly MapObject[], tileSize: number) => {
  const features: { art: Art; draw: typeof spray }[] = []
  for (const object of objects) {
    if (object.imageUrl) continue
    const fountain = object.asset === 'plaza-fountain'
    const tavern = object.asset === 'slot-holdem-tavern'
    if (!fountain && !tavern && object.asset !== 'cottage-mushroom') continue
    const { x, y, depth } = objectPlacement(object, tileSize)
    const width = object.w * tileSize
    const left = fountain ? 0 : tavern ? 0.17 : 0.21
    const height = fountain ? 0 : tavern ? 1.07 : 0.98
    const art = scene.add
      .graphics()
      .setPosition(x + left * width, y - height * width)
      .setScale(width / (fountain ? 64 : 100))
      .setDepth(depth + LOBBY_LAYOUT.depth.overlayBias)
    features.push({ art, draw: fountain ? spray : smoke })
  }
  let elapsed = 0
  let next = 0
  const update = (delta: number) => {
    elapsed += delta
    if (elapsed < next) return
    next = elapsed + 40
    for (const { art, draw } of features) draw(art.clear(), elapsed)
  }
  return {
    update,
    destroy: () => {
      for (const { art } of features) art.destroy()
    },
  }
}

export { createLandmarks }

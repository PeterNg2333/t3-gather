import type Phaser from 'phaser'
import { LOBBY_LAYOUT } from '@/engine/scenes/lobby-layout.helper.ts'
import { ensureDrawnTexture } from '@/engine/scenes/lobby-art.helper.ts'
import { STAGE } from '@/shared/lobby/arena/arena.helper.ts'

type Art = Phaser.GameObjects.Graphics

const paintSteps = (art: Art, span: number) => {
  art.fillStyle(0x483521, 0.28).fillRoundedRect(-span / 2 - 3, 0, span + 6, 25, 5)
  for (let n = 2; n >= 0; n--) {
    const x = -span / 2 + 3 * (2 - n)
    const y = n * 7
    art.fillStyle(0x5c351e).fillRoundedRect(x, y, -2 * x, 10, 2)
    art.fillStyle(0xa45a2b).fillRect(x + 1, y + 2, -2 * x - 2, 6)
    art.fillStyle(0xd9904b).fillRect(x + 1, y, -2 * x - 2, 5)
    art.fillStyle(0xffcf84).fillRect(x + 1, y + 4, -2 * x - 2, 1)
    for (const side of [-1, 1]) art.fillStyle(0x704123).fillCircle(side * (x + 4), y + 2, 1)
  }
}

const paintCrest = (art: Art) => {
  art.lineStyle(2, 0xb7733a, 0.65).strokeCircle(0, 0, 43)
  art.lineStyle(1, 0xfff2c1).strokeCircle(0, 0, 41)
  art.lineStyle(2, 0xb7733a, 0.65).strokeCircle(0, 0, 35)
  for (let i = 0; i < 16; i++) {
    art.save().rotateCanvas((i * Math.PI) / 8)
    art.fillStyle(0xbc7133, 0.75).fillTriangle(-2, 37, 2, 37, 0, 40)
    art.fillStyle(0xc47836, 0.65).fillTriangle(-2, 46, 2, 46, 0, i % 2 ? 50 : 55)
    art.restore()
  }
  for (let i = 0; i < 8; i++) {
    art.save().rotateCanvas((i * Math.PI) / 4)
    art.fillStyle(0xb96b2e, 0.65).fillTriangle(-6, 10, 0, 32, 0, 12)
    art.fillStyle(0xe1a34c, 0.9).fillTriangle(6, 10, 0, 32, 0, 12)
    art.restore()
  }
  art.fillStyle(0xbb7234, 0.7).fillCircle(0, 0, 10)
  art.fillStyle(0xffedaf).fillCircle(0, 0, 7)
}

const paintRim = (art: Art, w: number, h: number) => {
  art.fillStyle(0x432916, 0.25).fillRoundedRect(-4, h - 5, w + 9, 20, 6)
  art.fillStyle(0x60321e).fillRect(0, h - 3, w, 14)
  for (let x = 1; x < w; x += 16) {
    art.fillStyle(x % 32 === 1 ? 0x98512b : 0x854321).fillRect(x, h, 15, 9)
    art.fillStyle(0xc97a39).fillRect(x, h, 2, 9)
  }
  for (const [inset, width, color] of [
    [0, 3, 0x60321e],
    [3, 5, 0xae6032],
    [4, 2, 0xe9a655],
    [7, 2, 0x794121],
    [9, 2, 0xffe6a3],
    [16, 1, 0xbf7739],
  ])
    art.lineStyle(width, color).strokeRect(inset, inset, w - 2 * inset, h - 2 * inset)
  for (const x of [0, w]) {
    const color = x ? 0x297783 : 0xb44a31
    const left = x ? w - 14 : 10
    art.fillStyle(color).fillRect(left, 10, 4, h - 20)
    for (const y of [0, h]) {
      art
        .save()
        .translateCanvas(x, y)
        .scaleCanvas(x ? -1 : 1, y ? -1 : 1)
      art
        .fillStyle(color)
        .fillRect(10, 10, w / 2 - 10, 4)
        .fillTriangle(10, 10, 46, 10, 10, 46)
      art.fillStyle(0xffdf86).fillTriangle(18, 18, 28, 18, 18, 28)
      art.fillStyle(0x5d301e).fillRoundedRect(-2, -2, 15, 15, 3)
      art.fillStyle(0xe3a44b).fillRoundedRect(-1, -1, 13, 13, 3)
      art.fillStyle(0x875026).fillCircle(5, 5, 4)
      art.fillStyle(0xffda81).fillCircle(5, 4, 3)
      art.restore()
    }
  }
}

const drawArenaStage = (scene: Phaser.Scene, tile: number) => {
  const w = STAGE.w * 32
  const h = STAGE.h * 32
  const key = ensureDrawnTexture(scene, 'campus:arena-stage', (w + 64) * 2, (h + 64) * 2, (art) => {
    art.scaleCanvas(2, 2).translateCanvas(32, 32)
    paintRim(art, w, h)
    for (const [x, y, angle] of [
      [w / 2, h, 0],
      [0, h / 2, 1],
      [w / 2, 0, 2],
      [w, h / 2, 3],
    ]) {
      art
        .save()
        .translateCanvas(x, y)
        .rotateCanvas((angle * Math.PI) / 2)
      paintSteps(art, angle % 2 ? 72 : 110)
      art.restore()
    }
    art.translateCanvas(w / 2, h / 2)
    paintCrest(art)
  })
  scene.add
    .image((STAGE.x - 1) * tile, (STAGE.y - 1) * tile, key)
    .setOrigin(0)
    .setScale(tile / 64)
    .setDepth(LOBBY_LAYOUT.depth.decorBase - 0.1)
}

export { drawArenaStage }

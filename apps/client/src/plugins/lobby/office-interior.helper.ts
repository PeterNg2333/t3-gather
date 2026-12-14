import type Phaser from 'phaser'
import { ensureDrawnTexture } from '@/engine/scenes/lobby-art.helper.ts'
import { LOBBY_LAYOUT, sortDepth } from '@/engine/scenes/lobby-layout.helper.ts'

const foyerMat = (scene: Phaser.Scene) =>
  ensureDrawnTexture(scene, 'office:foyer-mat', 272, 92, (g) => {
    g.fillStyle(0x653b27, 0.19).fillRoundedRect(5, 7, 262, 85, 8)
    g.fillStyle(0x49655b).fillRoundedRect(6, 2, 260, 85, 7)
    g.lineStyle(3, 0xeac79a).strokeRoundedRect(12, 8, 248, 73, 4)
    g.lineStyle(1.5, 0xf2daa1).strokeRoundedRect(18, 14, 236, 61, 2)
    for (let x = 22; x <= 252; x += 4) {
      g.fillStyle(0xc9dfc2, 0.06).fillRect(x, 17, 2, 56)
    }
    for (const i of [-3, -2, 2, 3]) {
      const cx = 136 + i * 31
      const r = Math.abs(i) === 2 ? 10 : 5
      g.fillStyle(0xf1d9ae, 0.92)
        .fillTriangle(cx - r, 45, cx, 45 - r, cx + r, 45)
        .fillTriangle(cx - r, 45, cx, 45 + r, cx + r, 45)
      if (r > 6) g.fillStyle(0x976242).fillCircle(cx, 45, r / 3)
    }
    for (let y = 8; y < 83; y += 5) {
      g.fillStyle(0xe2c48b).fillRect(0, y, 7, 2).fillRect(265, y, 7, 2)
    }
  })

const porchLight = (scene: Phaser.Scene) =>
  ensureDrawnTexture(scene, 'office:porch-light', 96, 96, (g) => {
    for (let r = 46; r >= 16; r -= 4) g.fillStyle(0xffdf76, 0.06).fillCircle(48, 48, r)
    g.fillStyle(0x643b21).fillRoundedRect(42, 22, 12, 58, 3)
    g.fillStyle(0x472d20).fillRoundedRect(34, 32, 28, 36, 5)
    g.fillStyle(0xffcf68).fillRoundedRect(37, 35, 22, 29, 3)
    g.fillStyle(0xfff1b1).fillRoundedRect(39, 36, 18, 24, 2)
    g.fillStyle(0xfff9d5).fillEllipse(48, 47, 13, 19)
    g.fillStyle(0x643b21).fillTriangle(28, 34, 48, 20, 68, 34)
    g.fillStyle(0xad7544).fillTriangle(34, 32, 48, 23, 62, 32)
    g.fillStyle(0x895432).fillRect(31, 65, 34, 4)
    g.fillStyle(0xecba70).fillCircle(48, 74, 3)
  })

const dressOffice = (scene: Phaser.Scene, tile: number) => {
  scene.add
    .image(24 * tile, 9.91 * tile, foyerMat(scene))
    .setDisplaySize(4.38 * tile, 1.35 * tile)
    .setDepth(LOBBY_LAYOUT.depth.decorBase)
  scene.add
    .text(24 * tile, 9.91 * tile, '777', {
      fontFamily: 'Georgia, serif',
      fontSize: '24px',
      fontStyle: 'bold',
      resolution: 2,
      color: '#ffe0a8',
    })
    .setOrigin(0.5)
    .setScale(tile / 48)
    .setDepth(LOBBY_LAYOUT.depth.decorBase + 0.01)
  for (const x of [21.55, 26.45]) {
    scene.add
      .image(x * tile, 11.44 * tile, porchLight(scene))
      .setDisplaySize(tile, tile)
      .setDepth(sortDepth(13.44))
  }
}

export { dressOffice }

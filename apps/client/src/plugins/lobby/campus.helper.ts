import type Phaser from 'phaser'
import { LOBBY_LAYOUT } from '@/engine/scenes/lobby-layout.helper.ts'
import { CAMPUS_SURFACES } from '@/shared/lobby/campus.catalog.ts'

const deckTrim = (scene: Phaser.Scene, tileSize: number) => {
  const art = scene.add.graphics().setDepth(LOBBY_LAYOUT.depth.decorBase - 0.2)
  for (const surface of CAMPUS_SURFACES) {
    if (surface.material !== 'deck') continue
    const x = surface.x * tileSize
    const y = surface.y * tileSize
    const w = surface.w * tileSize
    const h = surface.h * tileSize
    art.fillStyle(0x513924, 0.2).fillRoundedRect(x - 3, y + h - 3, w + 6, 11, 4)
    art.fillStyle(0x835536).fillRect(x, y + h - 2, w, 6)
    art.lineStyle(2, 0x855632).strokeRect(x, y, w, h)
    art.lineStyle(1.5, 0xffda9c).strokeRect(x + 2, y + 2, w - 4, h - 4)
    for (let i = 0; i <= surface.w; i++) {
      const edge = x + i * tileSize
      art.fillStyle(0x6c4227).fillRect(edge - 1, y + h, 2, 4)
      art.fillStyle(0xffdc9f).fillCircle(edge, y + h - 2, 1)
    }
  }
}

const steppingStones = (scene: Phaser.Scene, tileSize: number) => {
  const art = scene.add.graphics().setDepth(LOBBY_LAYOUT.depth.decorBase + 0.5)
  const stones = [
    [40.6, 25.18, 0.76],
    [40.18, 25.53, 0.65],
    [40.4, 25.95, 0.54],
    [40.05, 26.41, 0.4],
    [8.2, 26.4, 0.77],
    [8.68, 26.86, 0.6],
    [9.14, 27.26, 0.72],
    [9.36, 27.9, 0.48],
    [9.55, 28.4, 0.61],
    [9.29, 29, 0.53],
    [8.91, 29.54, 0.38],
  ] as const
  for (const [col, row, size] of stones) {
    const x = col * tileSize
    const y = row * tileSize
    const w = size * tileSize
    const slope = Math.sin(x) * 0.22
    const edge = [
      [-0.45, -0.15],
      [-0.15, -0.33],
      [0.31, -0.26],
      [0.51, 0],
      [0.24, 0.28],
      [-0.27, 0.3],
      [-0.52, 0.1],
    ] as const
    art.fillStyle(0x6c5938, 0.2).fillEllipse(x, y + 2, w + 4, w * 0.72)
    for (const offset of [0, -1.5]) {
      art.beginPath()
      for (const [i, [u, v]] of edge.entries()) {
        const left = x + u * w
        const top = y + (v + slope * u) * w + offset
        if (i === 0) art.moveTo(left, top)
        else art.lineTo(left, top)
      }
      art
        .closePath()
        .fillStyle(offset ? 0xe5d6b6 : 0xb49a79)
        .fillPath()
    }
    art.lineStyle(1, 0xa28e6b, 0.84).strokePath()
  }
}

const drawCampusPaths = (scene: Phaser.Scene, tileSize: number) => {
  deckTrim(scene, tileSize)
  steppingStones(scene, tileSize)
}

export { drawCampusPaths }

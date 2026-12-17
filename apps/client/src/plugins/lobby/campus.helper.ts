import { dressOffice } from './office-interior.helper.ts'
import { drawArenaStage } from './arena-stage.helper.ts'
import { drawLandscape, type LandscapeHandle } from './landscape.helper.ts'
import type Phaser from 'phaser'
import { LOBBY_LAYOUT } from '@/engine/scenes/lobby-layout.helper.ts'
import { CAMPUS_SURFACES } from '@/shared/lobby/campus.catalog.ts'
import type { LobbyEnvironment } from '@/shared/lobby/theme.dto.ts'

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

const creekMouth = (scene: Phaser.Scene, size: number) => {
  const art = scene.add
    .graphics()
    .setDepth(LOBBY_LAYOUT.depth.decorBase - 0.1)
    .setPosition(34 * size, 13.43 * size)
    .setScale(size / 32)
  art.fillStyle(0x4b3a2f, 0.21).fillEllipse(1, 2, 80, 17)
  art.fillStyle(0x44382b).fillEllipse(0, 0, 62, 28)
  art.fillStyle(0x31564f).fillEllipse(0, 3, 49, 18)
  art.fillStyle(0x44847b).fillEllipse(0, 6, 43, 14)
  art.fillStyle(0x83bdb4, 0.9).fillEllipse(1, 10, 38, 12)
  for (let i = 0; i < 11; i++) {
    const start = Math.PI * (1 + i / 11)
    const end = start + Math.PI / 11
    const points = [
      [25, 12, start],
      [37, 22, start],
      [37, 22, end],
      [25, 12, end],
    ].map(([rx, ry, a]) => ({ x: rx * Math.cos(a), y: ry * Math.sin(a) + 2 }))
    art.fillStyle([0xbba383, 0xd1b898, 0xc8b092][i % 3]).lineStyle(1.2, 0x735a44)
    art.beginPath().moveTo(points[0].x, points[0].y)
    for (const point of points.slice(1)) art.lineTo(point.x, point.y)
    art.closePath().fillPath().strokePath()
    art
      .lineStyle(1, 0xffe3b8)
      .lineBetween(points[1].x, points[1].y + 1.5, points[2].x, points[2].y + 1.5)
  }
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const sx = sign * (30 + i * 2)
      const sy = i * 5
      art.fillStyle(0xbca182).fillRoundedRect(sx - 6, sy, 12, 6, 2)
      art.lineStyle(1, 0x735a44).strokeRoundedRect(sx - 6, sy, 12, 6, 2)
      art.lineStyle(1, 0xecd8b5).lineBetween(sx - 4, sy + 1.5, sx + 4, sy + 1.5)
    }
    for (let i = 0; i < 5; i++) {
      const sx = sign * (25 + 3 * i)
      const sy = 16 + (i % 3) * 3
      art.fillStyle(0x675a37, 0.35).fillEllipse(sx, sy + 2, 10, 6)
      art.fillStyle(i % 2 ? 0xb0a493 : 0xafa282).fillEllipse(sx, sy, 9, 6)
      art.fillStyle(0xe5daba).fillEllipse(sx - 1, sy - 1, 6, 3)
    }
  }
  for (const [x, y, w] of [
    [-12, 9, 6],
    [2, 8, 9],
    [-5, 13, 8],
    [11, 14, 4],
    [-10, 17, 4],
  ])
    art.lineStyle(1, 0xeefff2, 0.74).lineBetween(x, y, x + w, y)
}

const riverDelta = (scene: Phaser.Scene, size: number) => {
  const bank = scene.add
    .graphics()
    .setScale(size / 32)
    .setPosition(34 * size, 36 * size)
    .setDepth(LOBBY_LAYOUT.depth.floor + 0.6)
  const foam = scene.add
    .graphics()
    .setScale(size / 32)
    .setPosition(34 * size, 36 * size)
    .setDepth(LOBBY_LAYOUT.depth.floor + 0.7)
  for (let i = 0; i < 24; i++) {
    const x = (i - 12) * 2
    const wave = Math.sin(i * 0.58) * 2 + Math.sin(i * 1.29)
    const depth = 15 - Math.abs(x) * 0.28 + wave
    bank.fillStyle(0x6cc1b8, 0.83).fillRect(x, -3 + wave, 2, depth + 3)
    bank.fillStyle(0x8bd3c8, 0.54).fillRect(x, -6 + wave, 2, 6 + wave)
    bank.fillStyle(0x4cabb0, 0.41).fillRect(x, depth + wave - 3, 2, 4 + wave)
    if (i % 3 === 0) foam.fillStyle(0xe0fff5, 0.84).fillEllipse(x, 4 + wave, 4 + (i % 5), 2)
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const x = side * (22 + i * 3)
      const y = 1 + i * 1.5 - Math.sin(i * 2.6) * 3
      const w = 10 + Math.cos(i * 2.7) * 4
      bank.fillStyle(0x446866, 0.45).fillEllipse(x, y + 2, w + 3, 6)
      bank.fillStyle(0x887d69).fillEllipse(x, y, w, 8)
      bank.fillStyle(0xcbbca1).fillEllipse(x - 0.6, y - 1.9, w - 1, 6)
      bank.fillStyle(0xede1c4).fillEllipse(x - 1.3, y - 3, w * 0.55, 2.7)
    }
    foam
      .fillStyle(0xe7fff7, 0.76)
      .fillEllipse(side * 13, 12, 8, 1.7)
      .fillEllipse(side * 7, 17, 6, 1.4)
  }
  scene.tweens.add({
    targets: foam,
    y: 36 * size + 4,
    alpha: 0.24,
    duration: 825,
    ease: 'Sine.InOut',
    yoyo: true,
    repeat: -1,
  })
}

const drawCampusPaths = (
  scene: Phaser.Scene,
  tileSize: number,
  environment?: LobbyEnvironment,
): LandscapeHandle => {
  const landscape = drawLandscape(scene, tileSize, environment)
  drawArenaStage(scene, tileSize)
  riverDelta(scene, tileSize)
  deckTrim(scene, tileSize)
  creekMouth(scene, tileSize)
  dressOffice(scene, tileSize)
  return landscape
}

export { drawCampusPaths }

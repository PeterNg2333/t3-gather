import { SEASON_ART, type Season } from '@/shared/lobby/seasons.catalog.ts'
import type Phaser from 'phaser'
import { ensureDrawnTexture } from './lobby-art.helper.ts'

const MEADOW = { frames: 15, width: 120, height: 64, variants: 3, rows: 3 } as const

const paintStrip = (
  art: Phaser.GameObjects.Graphics,
  variant: number,
  frame: number,
  season: Season,
) => {
  const { grass: bladeColors, shine } = SEASON_ART[season]
  const x = MEADOW.width * (frame + 0.5)
  const bend = (frame - 7) / 7
  let seed = 5781 + variant * 119
  const sample = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  art.fillStyle(bladeColors[0], 0.22).fillEllipse(x, 53, 78, 19)
  for (let i = 0; i < 38; i++) {
    const root = x - 34 + sample() * 68
    const bottom = 48 + i * 0.33 + Math.sin(root - x) * 1.7
    const height =
      (22 + sample() * 24 + 5 * Math.cos(root - x)) *
      (1 - 0.12 * bend * bend) *
      (1 - 0.38 * ((root - x) / 34) ** 4)
    const spread = (sample() - 0.5) * 14
    const flex = (bend * (11 + sample() * 10) * height) / 48
    const tip = root + spread + flex
    const mid = root + spread * 0.2 + flex * 0.24
    const half = bottom - height * 0.53
    const width = 1.4 + sample() * 2
    const leaf = bladeColors[Math.floor(sample() * bladeColors.length)]
    art
      .fillStyle(bladeColors[0], 0.52)
      .fillTriangle(root - width, bottom, root + width, bottom, mid, half - 4)
    art
      .fillStyle(leaf, 0.71)
      .fillTriangle(root - width, bottom, mid - width * 0.68, half, mid + width * 0.74, half)
    art.fillTriangle(root - width, bottom, root + width, bottom, mid + width * 0.74, half)
    art
      .fillStyle(leaf)
      .fillTriangle(mid - width * 0.68, half, mid + width * 0.74, half, tip, bottom - height)
    art
      .fillStyle(shine, 0.68)
      .fillTriangle(mid, half, mid + width * 0.7, half, tip, bottom - height)
    if (variant === 2 && i % 17 === 0)
      art.fillStyle(0xfff3be, 0.9).fillEllipse(tip, bottom - height, 3, 5)
  }
}

const meadowTextures = (scene: Phaser.Scene, season: Season) =>
  Array.from({ length: MEADOW.variants }, (_, variant) => {
    const { frames, width, height } = MEADOW
    const key = ensureDrawnTexture(
      scene,
      `lobby:meadow-${season}-${variant}`,
      width * frames,
      height,
      (art) => {
        for (let frame = 0; frame < frames; frame++) paintStrip(art, variant, frame, season)
      },
    )
    const texture = scene.textures.get(key)
    for (let frame = 0; frame < frames; frame++) {
      if (!texture.has(String(frame))) texture.add(frame, 0, frame * width, 0, width, height)
    }
    return key
  })

export { MEADOW, meadowTextures }

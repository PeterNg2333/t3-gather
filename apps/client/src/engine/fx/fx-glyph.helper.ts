import type Phaser from 'phaser'
import type { FxSprite } from '@/shared/lobby/fx/fx.types.ts'
import { ensureDrawnTexture } from '@/engine/scenes/lobby-art.helper.ts'
import { ensureTwinkleTexture } from './fx-sprite.helper.ts'

const GLYPH_SIZE = 32
const WHITE = 0xffffff
const KEY_PREFIX = 'fx:glyph:'

type Graphics = Phaser.GameObjects.Graphics
type GlyphDraw = (graphics: Graphics) => void

interface Glyph {
  draw: GlyphDraw
  tinted: boolean
}

const C = GLYPH_SIZE / 2

const star: GlyphDraw = (g) => {
  g.fillStyle(WHITE, 1)
  g.beginPath()
  for (let index = 0; index < 10; index += 1) {
    const radius = index % 2 === 0 ? 14 : 6
    const angle = -Math.PI / 2 + (index / 10) * Math.PI * 2
    const x = C + Math.cos(angle) * radius
    const y = C + Math.sin(angle) * radius
    if (index === 0) g.moveTo(x, y)
    else g.lineTo(x, y)
  }
  g.closePath().fillPath()
}

const snowflake: GlyphDraw = (g) => {
  g.lineStyle(2, WHITE, 1)
  for (let spoke = 0; spoke < 3; spoke += 1) {
    const angle = (spoke / 3) * Math.PI
    g.lineBetween(
      C - Math.cos(angle) * 13,
      C - Math.sin(angle) * 13,
      C + Math.cos(angle) * 13,
      C + Math.sin(angle) * 13,
    )
  }
  g.fillStyle(WHITE, 1).fillCircle(C, C, 3)
}

const petal: GlyphDraw = (g) => {
  g.fillStyle(WHITE, 1).fillEllipse(C, C, 12, 24)
  g.fillStyle(WHITE, 0.5).fillEllipse(C, C - 3, 5, 12)
}

const feather: GlyphDraw = (g) => {
  g.fillStyle(WHITE, 0.9).fillEllipse(C, C, 9, 26)
  g.lineStyle(2, WHITE, 1).lineBetween(C, 3, C, GLYPH_SIZE - 3)
}

const crystal: GlyphDraw = (g) => {
  g.fillStyle(WHITE, 1).fillTriangle(C, 2, C - 9, C, C + 9, C)
  g.fillStyle(WHITE, 0.65).fillTriangle(C - 9, C, C + 9, C, C, GLYPH_SIZE - 2)
}

const heart: GlyphDraw = (g) => {
  g.fillStyle(WHITE, 1)
  g.fillCircle(C - 6, C - 4, 7)
  g.fillCircle(C + 6, C - 4, 7)
  g.fillTriangle(C - 13, C - 1, C + 13, C - 1, C, C + 13)
}

const firework: GlyphDraw = (g) => {
  g.lineStyle(2, WHITE, 1)
  for (let ray = 0; ray < 8; ray += 1) {
    const angle = (ray / 8) * Math.PI * 2
    g.lineBetween(
      C + Math.cos(angle) * 4,
      C + Math.sin(angle) * 4,
      C + Math.cos(angle) * 14,
      C + Math.sin(angle) * 14,
    )
  }
  g.fillStyle(WHITE, 1).fillCircle(C, C, 3)
}

const card: GlyphDraw = (g) => {
  g.fillStyle(0xf8f8f0, 1).fillRoundedRect(7, 2, 18, 28, 3)
  g.lineStyle(1, 0x404040, 1).strokeRoundedRect(7, 2, 18, 28, 3)
  g.fillStyle(0xd23030, 1)
  g.fillCircle(C - 3, C - 2, 3.5)
  g.fillCircle(C + 3, C - 2, 3.5)
  g.fillTriangle(C - 6.5, C - 1, C + 6.5, C - 1, C, C + 8)
}

const gift: GlyphDraw = (g) => {
  g.fillStyle(0xd23030, 1).fillRect(5, 12, 22, 16)
  g.fillStyle(0xe85050, 1).fillRect(4, 8, 24, 6)
  g.fillStyle(0xffd24a, 1).fillRect(C - 2, 8, 4, 20)
  g.lineStyle(2, 0xffd24a, 1)
  g.strokeEllipse(C - 5, 5, 8, 6)
  g.strokeEllipse(C + 5, 5, 8, 6)
}

const tree: GlyphDraw = (g) => {
  g.fillStyle(0x6b4423, 1).fillRect(C - 2, 24, 4, 7)
  g.fillStyle(0x2f8f46, 1)
  g.fillTriangle(C, 2, C - 9, 13, C + 9, 13)
  g.fillTriangle(C, 8, C - 12, 21, C + 12, 21)
  g.fillTriangle(C, 14, C - 14, 27, C + 14, 27)
  g.fillStyle(0xffd24a, 1).fillCircle(C, 4, 2.5)
}

const sleigh: GlyphDraw = (g) => {
  g.fillStyle(0xc0392b, 1).fillRoundedRect(4, 11, 22, 11, 3)
  g.lineStyle(2, 0xffd24a, 1)
  g.lineBetween(2, 26, 28, 26)
  g.lineBetween(26, 26, 29, 21)
  g.lineBetween(8, 22, 8, 26)
  g.lineBetween(22, 22, 22, 26)
}

const lantern: GlyphDraw = (g) => {
  g.lineStyle(2, 0x6b4423, 1).lineBetween(C, 1, C, 6)
  g.fillStyle(0xd63a2a, 1).fillEllipse(C, C, 20, 22)
  g.fillStyle(0xffd24a, 1)
    .fillRect(C - 5, 3, 10, 3)
    .fillRect(C - 5, 25, 10, 3)
  g.fillStyle(0xffe9a0, 0.6).fillEllipse(C, C, 8, 14)
}

const balloon: GlyphDraw = (g) => {
  g.fillStyle(0xe84a8a, 1).fillEllipse(C, 12, 18, 22)
  g.fillStyle(0xffffff, 0.45).fillEllipse(C - 4, 8, 4, 7)
  g.fillTriangle(C - 3, 22, C + 3, 22, C, 26)
  g.lineStyle(1, 0x606060, 1).lineBetween(C, 26, C, 31)
}

const bird: GlyphDraw = (g) => {
  g.fillStyle(0x3a7bd5, 1).fillEllipse(C, C + 1, 16, 10)
  g.fillTriangle(C + 7, C - 2, C + 13, C, C + 7, C + 3)
  g.fillStyle(0x2a5ba5, 1).fillTriangle(C - 4, C, C + 2, C, C - 3, C - 10)
  g.fillStyle(0xffffff, 1).fillCircle(C + 4, C - 1, 1.5)
}

const snowman: GlyphDraw = (g) => {
  g.fillStyle(0xffffff, 1).fillCircle(C, 22, 9).fillCircle(C, 11, 6.5)
  g.fillStyle(0x303030, 1)
    .fillCircle(C - 2.5, 10, 1)
    .fillCircle(C + 2.5, 10, 1)
  g.fillStyle(0xe8832a, 1).fillTriangle(C, 11, C + 6, 12, C, 13)
  g.fillStyle(0x303030, 1)
    .fillRect(C - 5, 2, 10, 3)
    .fillRect(C - 3, 0, 6, 3)
}

const GLYPHS: Readonly<Record<Exclude<FxSprite, 'none'>, Glyph>> = {
  card: { draw: card, tinted: false },
  gift: { draw: gift, tinted: false },
  tree: { draw: tree, tinted: false },
  sleigh: { draw: sleigh, tinted: false },
  star: { draw: star, tinted: true },
  snowflake: { draw: snowflake, tinted: true },
  petal: { draw: petal, tinted: true },
  lantern: { draw: lantern, tinted: false },
  firework: { draw: firework, tinted: true },
  feather: { draw: feather, tinted: true },
  crystal: { draw: crystal, tinted: true },
  heart: { draw: heart, tinted: true },
  balloon: { draw: balloon, tinted: false },
  bird: { draw: bird, tinted: false },
  snowman: { draw: snowman, tinted: false },
  custom1: { draw: star, tinted: true },
  custom2: { draw: star, tinted: true },
}

interface GlyphTexture {
  key: string
  tinted: boolean
}

const ensureGlyphTexture = (scene: Phaser.Scene, sprite: FxSprite): GlyphTexture => {
  if (sprite === 'none') return { key: ensureTwinkleTexture(scene), tinted: true }
  const glyph = GLYPHS[sprite]
  const key = ensureDrawnTexture(
    scene,
    `${KEY_PREFIX}${sprite}`,
    GLYPH_SIZE,
    GLYPH_SIZE,
    glyph.draw,
  )
  return { key, tinted: glyph.tinted }
}

export { ensureGlyphTexture, GLYPH_SIZE, GLYPHS }
export type { GlyphTexture }

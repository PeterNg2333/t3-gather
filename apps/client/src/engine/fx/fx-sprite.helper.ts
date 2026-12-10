import type Phaser from 'phaser'
import type { FxMotif } from '@/shared/lobby/fx/fx.types.ts'
import { ensureDrawnTexture } from '@/engine/scenes/lobby-art.helper.ts'

const FX_TEXTURES = {
  glow: 'fx:glow',
  sphere: 'fx:sphere',
  ring: 'fx:ring',
  pillar: 'fx:pillar',
  burst: 'fx:burst',
  twinkle: 'fx:twinkle',
  circlePrefix: 'fx:circle:',
} as const

const SPRITE = {
  glow: 64,
  sphere: 96,
  ring: 64,
  burst: 96,
  twinkle: 24,
  white: 0xffffff,
} as const
const PILLAR = { width: 32, height: 128, slices: 16 } as const
const CIRCLE_SIZE = 128

type Graphics = Phaser.GameObjects.Graphics

const ensureGlowTexture = (scene: Phaser.Scene): string =>
  ensureDrawnTexture(scene, FX_TEXTURES.glow, SPRITE.glow, SPRITE.glow, (graphics) => {
    const center = SPRITE.glow / 2
    for (let step = 0; step < 8; step += 1) {
      graphics
        .fillStyle(SPRITE.white, 0.07 + step * 0.03)
        .fillCircle(center, center, center * (1 - step / 8))
    }
  })

const ensureSphereTexture = (scene: Phaser.Scene): string =>
  ensureDrawnTexture(scene, FX_TEXTURES.sphere, SPRITE.sphere, SPRITE.sphere, (graphics) => {
    const center = SPRITE.sphere / 2
    const radius = center - 2
    graphics.fillStyle(SPRITE.white, 0.06).fillCircle(center, center, radius)
    for (let step = 0; step < 10; step += 1) {
      const share = step / 9
      graphics
        .lineStyle(2, SPRITE.white, 0.03 + share * share * 0.45)
        .strokeCircle(center, center, radius * (0.62 + 0.38 * share))
    }
    graphics.lineStyle(1.5, SPRITE.white, 0.85).strokeCircle(center, center, radius)
    graphics.lineStyle(1, SPRITE.white, 0.35).beginPath()
    for (let step = 0; step <= 16; step += 1) {
      const angle = (step / 16) * Math.PI
      const x = center + Math.cos(angle) * radius
      const y = center + Math.sin(angle) * radius * 0.3
      if (step === 0) graphics.moveTo(x, y)
      else graphics.lineTo(x, y)
    }
    graphics.strokePath()
    for (let step = 0; step < 4; step += 1) {
      const shrink = 1 - step / 4
      graphics
        .fillStyle(SPRITE.white, 0.14 + step * 0.08)
        .fillEllipse(
          center - radius * 0.38,
          center - radius * 0.45,
          radius * 0.5 * shrink,
          radius * 0.28 * shrink,
        )
    }
  })

const ensureRingTexture = (scene: Phaser.Scene): string =>
  ensureDrawnTexture(scene, FX_TEXTURES.ring, SPRITE.ring, SPRITE.ring, (graphics) => {
    const center = SPRITE.ring / 2
    graphics.lineStyle(4, SPRITE.white, 0.35).strokeCircle(center, center, center - 4)
    graphics.lineStyle(2, SPRITE.white, 1).strokeCircle(center, center, center - 4)
  })

const ensurePillarTexture = (scene: Phaser.Scene): string =>
  ensureDrawnTexture(scene, FX_TEXTURES.pillar, PILLAR.width, PILLAR.height, (graphics) => {
    const sliceHeight = PILLAR.height / PILLAR.slices
    for (let slice = 0; slice < PILLAR.slices; slice += 1) {
      const fade = slice / (PILLAR.slices - 1)
      const y = slice * sliceHeight
      graphics.fillStyle(SPRITE.white, 0.18 * fade).fillRect(0, y, PILLAR.width, sliceHeight + 1)
      graphics
        .fillStyle(SPRITE.white, 0.3 * fade)
        .fillRect(6, y, PILLAR.width - 12, sliceHeight + 1)
      graphics
        .fillStyle(SPRITE.white, 0.55 * fade)
        .fillRect(12, y, PILLAR.width - 24, sliceHeight + 1)
    }
  })

const ensureBurstTexture = (scene: Phaser.Scene): string =>
  ensureDrawnTexture(scene, FX_TEXTURES.burst, SPRITE.burst, SPRITE.burst, (graphics) => {
    const center = SPRITE.burst / 2
    const spikes = 12
    const points: { x: number; y: number }[] = []
    for (let index = 0; index < spikes * 2; index += 1) {
      const radius = index % 2 === 0 ? center - 2 : center * 0.32
      const angle = (index / (spikes * 2)) * Math.PI * 2
      points.push({ x: center + Math.cos(angle) * radius, y: center + Math.sin(angle) * radius })
    }
    graphics.fillStyle(SPRITE.white, 0.55)
    graphics.beginPath()
    points.forEach((point, index) =>
      index === 0 ? graphics.moveTo(point.x, point.y) : graphics.lineTo(point.x, point.y),
    )
    graphics.closePath().fillPath()
    graphics.fillStyle(SPRITE.white, 0.9).fillCircle(center, center, center * 0.3)
  })

const ensureTwinkleTexture = (scene: Phaser.Scene): string =>
  ensureDrawnTexture(scene, FX_TEXTURES.twinkle, SPRITE.twinkle, SPRITE.twinkle, (graphics) => {
    const center = SPRITE.twinkle / 2
    graphics.fillStyle(SPRITE.white, 0.4).fillCircle(center, center, 4)
    graphics.lineStyle(2, SPRITE.white, 1)
    graphics.lineBetween(center, 1, center, SPRITE.twinkle - 1)
    graphics.lineBetween(1, center, SPRITE.twinkle - 1, center)
    graphics.fillStyle(SPRITE.white, 1).fillCircle(center, center, 2)
  })

const drawGlyph = (
  graphics: Graphics,
  motif: FxMotif,
  x: number,
  y: number,
  size: number,
  color: number = SPRITE.white,
  alpha = 1,
): void => {
  if (motif === 'cardSuits' || motif === 'hearts') {
    graphics.fillStyle(color, alpha)
    graphics.fillCircle(x - size * 0.3, y - size * 0.2, size * 0.35)
    graphics.fillCircle(x + size * 0.3, y - size * 0.2, size * 0.35)
    graphics.fillTriangle(
      x - size * 0.62,
      y - size * 0.05,
      x + size * 0.62,
      y - size * 0.05,
      x,
      y + size * 0.65,
    )
    return
  }
  if (motif === 'snowflakes') {
    for (let spoke = 0; spoke < 3; spoke += 1) {
      const angle = (spoke / 3) * Math.PI
      graphics.lineBetween(
        x - Math.cos(angle) * size,
        y - Math.sin(angle) * size,
        x + Math.cos(angle) * size,
        y + Math.sin(angle) * size,
      )
    }
    return
  }
  if (motif === 'stars' || motif === 'petals' || motif === 'flames') {
    graphics.fillStyle(color, alpha)
    graphics.fillTriangle(
      x,
      y - size,
      x - size * 0.8,
      y + size * 0.6,
      x + size * 0.8,
      y + size * 0.6,
    )
    graphics.fillTriangle(
      x,
      y + size,
      x - size * 0.8,
      y - size * 0.6,
      x + size * 0.8,
      y - size * 0.6,
    )
    return
  }
  graphics.lineBetween(x - size * 0.7, y - size, x + size * 0.7, y + size)
  graphics.lineBetween(x - size * 0.7, y + size, x + size * 0.7, y - size)
}

const ensureCircleTexture = (scene: Phaser.Scene, motif: FxMotif): string => {
  const key = `${FX_TEXTURES.circlePrefix}${motif}`
  return ensureDrawnTexture(scene, key, CIRCLE_SIZE, CIRCLE_SIZE, (graphics) => {
    const center = CIRCLE_SIZE / 2
    graphics.lineStyle(3, SPRITE.white, 1).strokeCircle(center, center, center - 3)
    graphics.lineStyle(2, SPRITE.white, 0.8).strokeCircle(center, center, center * 0.74)
    graphics.lineStyle(1, SPRITE.white, 0.7).strokeCircle(center, center, center * 0.42)
    for (let tick = 0; tick < 24; tick += 1) {
      const angle = (tick / 24) * Math.PI * 2
      const inner = center * 0.9
      const outer = center - 5
      graphics.lineBetween(
        center + Math.cos(angle) * inner,
        center + Math.sin(angle) * inner,
        center + Math.cos(angle) * outer,
        center + Math.sin(angle) * outer,
      )
    }
    graphics.lineStyle(2, SPRITE.white, 0.9)
    for (let glyph = 0; glyph < 6; glyph += 1) {
      const angle = (glyph / 6) * Math.PI * 2
      drawGlyph(
        graphics,
        motif,
        center + Math.cos(angle) * center * 0.58,
        center + Math.sin(angle) * center * 0.58,
        5,
      )
    }
    const triangle = center * 0.4
    for (const flip of [1, -1]) {
      graphics.lineBetween(
        center,
        center - flip * triangle,
        center - triangle * 0.87,
        center + flip * triangle * 0.5,
      )
      graphics.lineBetween(
        center - triangle * 0.87,
        center + flip * triangle * 0.5,
        center + triangle * 0.87,
        center + flip * triangle * 0.5,
      )
      graphics.lineBetween(
        center + triangle * 0.87,
        center + flip * triangle * 0.5,
        center,
        center - flip * triangle,
      )
    }
  })
}

export {
  CIRCLE_SIZE,
  drawGlyph,
  ensureBurstTexture,
  ensureCircleTexture,
  ensureGlowTexture,
  ensurePillarTexture,
  ensureRingTexture,
  ensureSphereTexture,
  ensureTwinkleTexture,
  FX_TEXTURES,
  PILLAR,
  SPRITE,
}

import type Phaser from 'phaser'
import { ensureDrawnTexture } from '@/engine/scenes/lobby-art.helper.ts'
import { fillPath, seeded, strokePath, WHITE, type Graphics } from './fx-impact-sprite.helper.ts'

const FIELD_SIZE = {
  puddle: { width: 128, height: 64 },
  link: { width: 12, height: 20 },
  hex: 96,
  vine: { width: 32, height: 96 },
  smoke: 64,
  rays: 128,
  portal: { width: 64, height: 96 },
  crest: { width: 96, height: 48 },
  wisp: { width: 24, height: 36 },
} as const

const keyOf = (name: string): string => `fx:field:${name}`

const sized = (
  scene: Phaser.Scene,
  name: string,
  width: number,
  height: number,
  draw: (g: Graphics) => void,
): string => ensureDrawnTexture(scene, keyOf(name), width, height, draw)

const ensurePuddleTexture = (scene: Phaser.Scene): string => {
  const { width, height } = FIELD_SIZE.puddle
  return sized(scene, 'puddle', width, height, (g) => {
    const random = seeded(31)
    const blob = (inset: number) =>
      Array.from({ length: 20 }, (_, index) => {
        const angle = (index / 20) * Math.PI * 2
        const wobble = 0.82 + random() * 0.18
        return {
          x: width / 2 + Math.cos(angle) * (width / 2 - inset) * wobble,
          y: height / 2 + Math.sin(angle) * (height / 2 - inset / 2) * wobble,
        }
      })
    g.fillStyle(WHITE, 0.45)
    fillPath(g, blob(2))
    g.fillStyle(WHITE, 0.7)
    fillPath(g, blob(22))
    g.fillStyle(WHITE, 1).fillEllipse(width * 0.38, height * 0.4, 14, 6)
  })
}

const ensureLinkTexture = (scene: Phaser.Scene): string => {
  const { width, height } = FIELD_SIZE.link
  return sized(scene, 'link', width, height, (g) => {
    g.lineStyle(3, WHITE, 1).strokeEllipse(width / 2, height / 2, width - 3, height - 3)
  })
}

const ensureHexTexture = (scene: Phaser.Scene): string =>
  sized(scene, 'hex', FIELD_SIZE.hex, FIELD_SIZE.hex, (g) => {
    const center = FIELD_SIZE.hex / 2
    const hexagon = (x: number, y: number, radius: number) =>
      Array.from({ length: 7 }, (_, index) => {
        const angle = (index / 6) * Math.PI * 2 + Math.PI / 6
        return { x: x + Math.cos(angle) * radius, y: y + Math.sin(angle) * radius }
      })
    g.fillStyle(WHITE, 0.18).fillCircle(center, center, center - 2)
    g.lineStyle(1, WHITE, 0.55)
    for (let ring = 0; ring < 6; ring += 1) {
      const angle = (ring / 6) * Math.PI * 2
      strokePath(g, hexagon(center + Math.cos(angle) * 26, center + Math.sin(angle) * 26, 13))
    }
    strokePath(g, hexagon(center, center, 13))
    g.lineStyle(3, WHITE, 1).strokeCircle(center, center, center - 3)
  })

const ensureVineTexture = (scene: Phaser.Scene): string => {
  const { width, height } = FIELD_SIZE.vine
  return sized(scene, 'vine', width, height, (g) => {
    const points = Array.from({ length: 13 }, (_, step) => ({
      x: width / 2 + Math.sin(step * 0.9) * (width / 3) * (1 - step / 14),
      y: height - (step / 12) * (height - 2),
    }))
    g.lineStyle(5, WHITE, 0.95)
    strokePath(g, points)
    g.fillStyle(WHITE, 1)
    points.slice(2, 11).forEach((point, index) => {
      const side = index % 2 === 0 ? 1 : -1
      fillPath(g, [
        { x: point.x, y: point.y - 3 },
        { x: point.x + side * 9, y: point.y - 6 },
        { x: point.x, y: point.y + 3 },
      ])
    })
  })
}

const ensureSmokeTexture = (scene: Phaser.Scene): string =>
  sized(scene, 'smoke', FIELD_SIZE.smoke, FIELD_SIZE.smoke, (g) => {
    const random = seeded(41)
    for (let puff = 0; puff < 7; puff += 1) {
      const angle = (puff / 7) * Math.PI * 2
      g.fillStyle(WHITE, 0.4 + random() * 0.2).fillCircle(
        32 + Math.cos(angle) * 13,
        32 + Math.sin(angle) * 10,
        12 + random() * 6,
      )
    }
    g.fillStyle(WHITE, 0.6).fillCircle(32, 32, 16)
  })

const ensureRaysTexture = (scene: Phaser.Scene): string =>
  sized(scene, 'rays', FIELD_SIZE.rays, FIELD_SIZE.rays, (g) => {
    const size = FIELD_SIZE.rays
    for (let ray = 0; ray < 7; ray += 1) {
      const spread = -0.5 + ray / 6
      const half = 0.035 + (ray % 2) * 0.02
      g.fillStyle(WHITE, 0.25 + (ray % 3) * 0.12)
      fillPath(g, [
        { x: size / 2, y: 0 },
        { x: size / 2 + Math.tan(spread - half) * size, y: size },
        { x: size / 2 + Math.tan(spread + half) * size, y: size },
      ])
    }
  })

const ensurePortalTexture = (scene: Phaser.Scene): string => {
  const { width, height } = FIELD_SIZE.portal
  return sized(scene, 'portal', width, height, (g) => {
    for (let step = 0; step < 6; step += 1)
      g.fillStyle(WHITE, 0.08 + step * 0.06).fillEllipse(
        width / 2,
        height / 2,
        width - 4 - step * 8,
        height - 4 - step * 12,
      )
    g.lineStyle(3, WHITE, 1).strokeEllipse(width / 2, height / 2, width - 4, height - 4)
    g.lineStyle(1, WHITE, 0.7).strokeEllipse(width / 2, height / 2, width - 18, height - 26)
  })
}

const ensureCrestTexture = (scene: Phaser.Scene): string => {
  const { width, height } = FIELD_SIZE.crest
  return sized(scene, 'crest', width, height, (g) => {
    const curl = Array.from({ length: 17 }, (_, step) => {
      const share = step / 16
      return { x: share * width, y: height - Math.sin(share * Math.PI * 0.85) * (height - 6) }
    })
    g.fillStyle(WHITE, 0.65)
    fillPath(g, [...curl, { x: width, y: height }, { x: 0, y: height }])
    g.lineStyle(4, WHITE, 1)
    strokePath(g, curl)
    g.fillStyle(WHITE, 0.9).fillCircle(width * 0.82, 12, 5)
  })
}

const ensureWispTexture = (scene: Phaser.Scene): string => {
  const { width, height } = FIELD_SIZE.wisp
  return sized(scene, 'wisp', width, height, (g) => {
    g.fillStyle(WHITE, 0.45)
    fillPath(g, [
      { x: width / 2, y: 0 },
      { x: width - 2, y: height * 0.62 },
      { x: width / 2, y: height },
      { x: 2, y: height * 0.62 },
    ])
    g.fillStyle(WHITE, 1).fillCircle(width / 2, height * 0.66, width / 4)
  })
}

export {
  ensureCrestTexture,
  ensureHexTexture,
  ensureLinkTexture,
  ensurePortalTexture,
  ensurePuddleTexture,
  ensureRaysTexture,
  ensureSmokeTexture,
  ensureVineTexture,
  ensureWispTexture,
  FIELD_SIZE,
}

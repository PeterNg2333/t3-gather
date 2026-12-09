import type Phaser from 'phaser'
import { ensureDrawnTexture } from '@/engine/scenes/lobby-art.helper.ts'

const IMPACT_TEXTURES = {
  crack: 'fx:crack',
  slash: 'fx:slash',
  spiral: 'fx:spiral',
  orb: 'fx:orb',
  spike: 'fx:spike',
  bolt: 'fx:bolt',
} as const

const IMPACT_SIZE = {
  crack: 128,
  slash: { width: 128, height: 48 },
  spiral: 128,
  orb: 96,
  spike: { width: 48, height: 96 },
  bolt: { width: 48, height: 192 },
} as const

const WHITE = 0xffffff

type Graphics = Phaser.GameObjects.Graphics
type Point = { x: number; y: number }

const seeded = (seed: number): (() => number) => {
  let state = seed
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296
    return state / 4_294_967_296
  }
}

const strokePath = (graphics: Graphics, points: readonly Point[]): void => {
  graphics.beginPath()
  points.forEach((point, index) =>
    index === 0 ? graphics.moveTo(point.x, point.y) : graphics.lineTo(point.x, point.y),
  )
  graphics.strokePath()
}

const fillPath = (graphics: Graphics, points: readonly Point[]): void => {
  graphics.beginPath()
  points.forEach((point, index) =>
    index === 0 ? graphics.moveTo(point.x, point.y) : graphics.lineTo(point.x, point.y),
  )
  graphics.closePath().fillPath()
}

const glowStroke = (graphics: Graphics, points: readonly Point[], width: number): void => {
  graphics.lineStyle(width * 3, WHITE, 0.25)
  strokePath(graphics, points)
  graphics.lineStyle(width, WHITE, 1)
  strokePath(graphics, points)
}

const jagged = (
  random: () => number,
  start: Point,
  angle: number,
  length: number,
  steps: number,
): Point[] => {
  const points = [start]
  let heading = angle
  for (let step = 1; step <= steps; step += 1) {
    heading += (random() - 0.5) * 1.1
    const previous = points[points.length - 1] ?? start
    points.push({
      x: previous.x + Math.cos(heading) * (length / steps),
      y: previous.y + Math.sin(heading) * (length / steps),
    })
  }
  return points
}

const ensureCrackTexture = (scene: Phaser.Scene): string =>
  ensureDrawnTexture(scene, IMPACT_TEXTURES.crack, IMPACT_SIZE.crack, IMPACT_SIZE.crack, (g) => {
    const random = seeded(7)
    const center = { x: IMPACT_SIZE.crack / 2, y: IMPACT_SIZE.crack / 2 }
    const branches = 7
    for (let branch = 0; branch < branches; branch += 1) {
      const angle = (branch / branches) * Math.PI * 2 + random() * 0.6
      const main = jagged(random, center, angle, center.x * (0.7 + random() * 0.28), 6)
      glowStroke(g, main, 2)
      const fork = main[2 + Math.floor(random() * 3)] ?? center
      glowStroke(g, jagged(random, fork, angle + (random() - 0.5) * 1.6, center.x * 0.35, 3), 1)
    }
    g.fillStyle(WHITE, 0.6).fillCircle(center.x, center.y, 5)
  })

const ensureSlashTexture = (scene: Phaser.Scene): string => {
  const { width, height } = IMPACT_SIZE.slash
  return ensureDrawnTexture(scene, IMPACT_TEXTURES.slash, width, height, (g) => {
    const crescent = (thickness: number): Point[] => {
      const steps = 24
      const outer: Point[] = []
      const inner: Point[] = []
      for (let step = 0; step <= steps; step += 1) {
        const share = step / steps
        const bow = Math.sin(share * Math.PI)
        const x = 2 + share * (width - 4)
        outer.push({ x, y: height - 3 - bow * (height - 8) })
        inner.push({ x, y: height - 3 - bow * (height - 8) + bow * thickness })
      }
      return [...outer, ...inner.reverse()]
    }
    g.fillStyle(WHITE, 0.25)
    fillPath(g, crescent(16))
    g.fillStyle(WHITE, 0.55)
    fillPath(g, crescent(9))
    g.fillStyle(WHITE, 1)
    fillPath(g, crescent(4))
  })
}

const ensureSpiralTexture = (scene: Phaser.Scene): string =>
  ensureDrawnTexture(scene, IMPACT_TEXTURES.spiral, IMPACT_SIZE.spiral, IMPACT_SIZE.spiral, (g) => {
    const center = IMPACT_SIZE.spiral / 2
    const arms = 3
    for (let arm = 0; arm < arms; arm += 1) {
      const start = (arm / arms) * Math.PI * 2
      let previous: Point = { x: center, y: center }
      for (let step = 1; step <= 28; step += 1) {
        const share = step / 28
        const angle = start + share * Math.PI * 2.2
        const radius = share * (center - 4)
        const next = { x: center + Math.cos(angle) * radius, y: center + Math.sin(angle) * radius }
        const width = 2 + Math.sin(share * Math.PI) * 9
        g.lineStyle(width * 1.8, WHITE, 0.2).lineBetween(previous.x, previous.y, next.x, next.y)
        g.lineStyle(width, WHITE, 0.85).lineBetween(previous.x, previous.y, next.x, next.y)
        previous = next
      }
    }
    g.fillStyle(WHITE, 0.7).fillCircle(center, center, 8)
  })

const ensureOrbTexture = (scene: Phaser.Scene): string =>
  ensureDrawnTexture(scene, IMPACT_TEXTURES.orb, IMPACT_SIZE.orb, IMPACT_SIZE.orb, (g) => {
    const center = IMPACT_SIZE.orb / 2
    for (let step = 0; step < 6; step += 1)
      g.fillStyle(WHITE, 0.16 + step * 0.03).fillCircle(center, center, center - 3 - step * 2)
    g.fillStyle(WHITE, 0.25).fillCircle(center, center, center * 0.55)
    g.lineStyle(4, WHITE, 0.5).strokeCircle(center, center, center - 5)
    g.lineStyle(2, WHITE, 1).strokeCircle(center, center, center - 3)
    g.fillStyle(WHITE, 1).fillEllipse(center - center * 0.3, center - center * 0.4, 18, 10)
  })

const ensureSpikeTexture = (scene: Phaser.Scene): string => {
  const { width, height } = IMPACT_SIZE.spike
  return ensureDrawnTexture(scene, IMPACT_TEXTURES.spike, width, height, (g) => {
    const flame = (spread: number, top: number): Point[] => [
      { x: width / 2 - spread, y: height },
      { x: width / 2 - spread * 0.8, y: height * 0.55 },
      { x: width / 2 - spread * 0.55, y: top + height * 0.25 },
      { x: width / 2 - spread * 0.2, y: height * 0.45 },
      { x: width / 2, y: top },
      { x: width / 2 + spread * 0.25, y: height * 0.42 },
      { x: width / 2 + spread * 0.6, y: top + height * 0.2 },
      { x: width / 2 + spread * 0.75, y: height * 0.6 },
      { x: width / 2 + spread, y: height },
    ]
    g.fillStyle(WHITE, 0.4)
    fillPath(g, flame(width / 2 - 1, 2))
    g.fillStyle(WHITE, 0.95)
    fillPath(g, flame(width / 4, height * 0.3))
  })
}

const ensureBoltTexture = (scene: Phaser.Scene): string => {
  const { width, height } = IMPACT_SIZE.bolt
  return ensureDrawnTexture(scene, IMPACT_TEXTURES.bolt, width, height, (g) => {
    const random = seeded(11)
    const points: Point[] = []
    for (let step = 0; step <= 10; step += 1)
      points.push({
        x: width / 2 + (step === 0 || step === 10 ? 0 : (random() - 0.5) * (width - 12)),
        y: (step / 10) * height,
      })
    glowStroke(g, points, 3)
    const fork = points[4] ?? { x: width / 2, y: height / 2 }
    glowStroke(g, jagged(random, fork, Math.PI * 0.35, height * 0.25, 3), 1.5)
  })
}

export {
  fillPath,
  glowStroke,
  jagged,
  seeded,
  strokePath,
  WHITE,
  ensureBoltTexture,
  ensureCrackTexture,
  ensureOrbTexture,
  ensureSlashTexture,
  ensureSpikeTexture,
  ensureSpiralTexture,
  IMPACT_SIZE,
  IMPACT_TEXTURES,
}
export type { Graphics }

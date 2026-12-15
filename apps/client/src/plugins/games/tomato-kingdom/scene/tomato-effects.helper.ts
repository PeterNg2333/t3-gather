import Phaser from 'phaser'
import {
  COFFEE_CAULDRON_POS,
  TOMATO_CANVAS,
  TOMATO_TOWER_POS,
} from '@/plugins/games/tomato-kingdom/constants.ts'

interface FireflyParticle {
  dot: Phaser.GameObjects.Arc
  glow: Phaser.GameObjects.Arc
  baseX: number
  baseY: number
  ampX: number
  ampY: number
  speed: number
  phase: number
}

interface ConfettiPiece {
  rect: Phaser.GameObjects.Rectangle
  vx: number
  vy: number
  spin: number
  life: number
  maxLife: number
}

interface FloatingBubble {
  container: Phaser.GameObjects.Container
  age: number
  ttl: number
  startY: number
  rise: number
}

const FIREFLY_SEEDS = [
  { x: 140, y: 120 },
  { x: 245, y: 95 },
  { x: 380, y: 84 },
  { x: 590, y: 88 },
  { x: 760, y: 112 },
  { x: 870, y: 190 },
  { x: 115, y: 380 },
  { x: 350, y: 465 },
  { x: 615, y: 472 },
  { x: 880, y: 340 },
] as const

const CONFETTI_COLORS = [0xe07a5f, 0xf2cc8f, 0x81b29a, 0x90b8d8, 0xd99b9b, 0xfff8e6] as const

class TomatoEffectsLayer {
  private readonly fireflies: FireflyParticle[] = []
  private readonly steamWisps: Phaser.GameObjects.Arc[] = []
  private readonly confetti: ConfettiPiece[] = []
  private readonly bubbles: FloatingBubble[] = []

  constructor(private readonly scene: Phaser.Scene) {
    for (let i = 0; i < 4; i += 1) {
      this.steamWisps.push(
        scene.add
          .circle(COFFEE_CAULDRON_POS.x, COFFEE_CAULDRON_POS.y - 12, 4 + i * 1.4, 0xfff8e6, 0.35)
          .setDepth(12),
      )
    }
    FIREFLY_SEEDS.forEach((seed, index) => {
      this.fireflies.push({
        glow: scene.add.circle(seed.x, seed.y, 9, 0xffe896, 0.24).setDepth(32),
        dot: scene.add.circle(seed.x, seed.y, 2.2, 0xfffbe0, 0.92).setDepth(33),
        baseX: seed.x,
        baseY: seed.y,
        ampX: 16 + (index % 3) * 8,
        ampY: 10 + (index % 4) * 5,
        speed: 0.55 + (index % 5) * 0.14,
        phase: index * 1.15,
      })
    })
  }

  spawnFloatingGlyph(
    x: number,
    y: number,
    glyph: string,
    style: Phaser.Types.GameObjects.Text.TextStyle,
    ttl: number,
    rise: number,
  ): void {
    const text = this.scene.add.text(x, y, glyph, style).setOrigin(0.5)
    const container = this.scene.add.container(0, 0, [text]).setDepth(31)
    this.bubbles.push({ container, age: 0, ttl, startY: 0, rise })
  }

  spawnBubble(x: number, y: number, message: string, ttl: number): void {
    const label = this.scene.add
      .text(0, 0, message, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#4a3525',
      })
      .setOrigin(0.5)
    const w = label.width + 22
    const h = label.height + 12
    const bg = this.scene.add.graphics()
    bg.fillStyle(0xfff8e6, 0.96).fillRoundedRect(-w / 2, -h / 2, w, h, 10)
    bg.lineStyle(1.5, 0xc9a975, 1).strokeRoundedRect(-w / 2, -h / 2, w, h, 10)
    const clampedX = Phaser.Math.Clamp(x, w / 2 + 12, TOMATO_CANVAS.width - w / 2 - 12)
    const clampedY = Phaser.Math.Clamp(y, h / 2 + 48, TOMATO_CANVAS.height - h / 2 - 44)
    const container = this.scene.add.container(clampedX, clampedY, [bg, label]).setDepth(45)
    this.bubbles.push({ container, age: 0, ttl, startY: clampedY, rise: 14 })
  }

  spawnCelebrationBurst(completedCount: number): void {
    for (let i = 0; i < 40; i += 1) {
      const angle = (Math.PI * 2 * i) / 40 + (i % 3) * 0.12
      const speed = 110 + (i % 5) * 42
      const rect = this.scene.add
        .rectangle(
          TOMATO_TOWER_POS.x,
          TOMATO_TOWER_POS.y - 10,
          7 + (i % 3) * 2,
          5 + (i % 2) * 3,
          CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        )
        .setDepth(42)
      this.confetti.push({
        rect,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 130,
        spin: (i % 2 === 0 ? 1 : -1) * (180 + (i % 4) * 60),
        life: 0,
        maxLife: 1.9 + (i % 4) * 0.25,
      })
    }
    this.spawnBubble(
      TOMATO_TOWER_POS.x,
      TOMATO_TOWER_POS.y - 128,
      `Sprint complete! 🍅 ×${completedCount}`,
      4,
    )
  }

  update(elapsed: number, dt: number): void {
    for (const fly of this.fireflies) {
      const t = elapsed * fly.speed + fly.phase
      const x = fly.baseX + Math.sin(t) * fly.ampX
      const y = fly.baseY + Math.cos(t * 1.3) * fly.ampY
      const alpha = 0.25 + (Math.sin(t * 2.2) + 1) * 0.35
      fly.dot.setPosition(x, y).setAlpha(alpha)
      fly.glow.setPosition(x, y).setAlpha(alpha * 0.32)
    }

    this.steamWisps.forEach((wisp, index) => {
      const cycle = (elapsed * 0.55 + index * 0.25) % 1
      const x = COFFEE_CAULDRON_POS.x + Math.sin(elapsed * 1.8 + index * 2) * 5
      wisp.setPosition(x, COFFEE_CAULDRON_POS.y - 10 - cycle * 32)
      wisp.setAlpha((1 - cycle) * 0.38)
      wisp.setScale(0.75 + cycle * 0.75)
    })

    for (let i = this.confetti.length - 1; i >= 0; i -= 1) {
      const piece = this.confetti[i]
      piece.life += dt
      piece.vy += 280 * dt
      piece.rect.x += piece.vx * dt
      piece.rect.y += piece.vy * dt
      piece.rect.angle += piece.spin * dt
      piece.rect.setAlpha(Math.max(0, 1 - piece.life / piece.maxLife))
      if (piece.life >= piece.maxLife) {
        piece.rect.destroy()
        this.confetti.splice(i, 1)
      }
    }

    for (let i = this.bubbles.length - 1; i >= 0; i -= 1) {
      const bubble = this.bubbles[i]
      bubble.age += dt
      const progress = Math.min(1, bubble.age / bubble.ttl)
      bubble.container.setY(bubble.startY - progress * bubble.rise)
      if (progress > 0.72) {
        bubble.container.setAlpha(Math.max(0, (1 - progress) / 0.28))
      }
      if (bubble.age >= bubble.ttl) {
        bubble.container.destroy()
        this.bubbles.splice(i, 1)
      }
    }
  }

  destroy(): void {
    for (const piece of this.confetti.splice(0)) piece.rect.destroy()
    for (const bubble of this.bubbles.splice(0)) bubble.container.destroy()
  }
}

export { TomatoEffectsLayer }

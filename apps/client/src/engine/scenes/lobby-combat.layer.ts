import type Phaser from 'phaser'
import { COMBAT_TEXT, type CombatLabel } from '@/shared/lobby/skill/combat-text.helper.ts'
import type { FxMotif, FxSprite } from '@/shared/lobby/fx/fx.types.ts'
import type { StatusBadge } from '@/shared/lobby/skill/skill-status.helper.ts'
import { ensureGlyphTexture, GLYPH_SIZE } from '@/engine/fx/fx-glyph.helper.ts'
import { artScale, LOBBY_LAYOUT } from './lobby-layout.helper.ts'

const COMBAT_LAYER = {
  fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
  fontPx: 15,
  badge: { sizePx: 16, gapPx: 3, liftPx: 34, rowMax: 4, glyphPx: 10, ringWidth: 2, corner: 4 },
  colors: { buff: 0x34d399, debuff: 0xf87171, fill: 0x0f172a, glyph: 0xf8fafc },
  symbols: { shield: 'S', guard: 'G', haste: '▲', slow: '▼', silence: '✕', freeze: '❄' },
  spreadPx: 14,
  burst: { scale: 1.25, ms: 90 },
  depthBoost: 900,
} as const

const MOTIF_SPRITE: Readonly<Record<FxMotif, FxSprite>> = {
  none: 'none',
  runes: 'crystal',
  rings: 'star',
  cardSuits: 'card',
  stars: 'star',
  snowflakes: 'snowflake',
  petals: 'petal',
  hearts: 'heart',
  leaves: 'petal',
  flames: 'firework',
  bubbles: 'balloon',
  feathers: 'feather',
  notes: 'bird',
  gifts: 'gift',
}

interface BadgeRing {
  graphics: Phaser.GameObjects.Graphics
  x: number
  polarity: StatusBadge['polarity']
  endsAt: number
  totalMs: number
}

interface BadgeRow {
  key: string
  container: Phaser.GameObjects.Container
  rings: BadgeRing[]
}

class LobbyCombatLayer {
  private readonly texts = new Set<Phaser.GameObjects.Text>()
  private readonly rows = new Map<string, BadgeRow>()

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly tileSize: number,
  ) {}

  damage(
    anchor: Phaser.GameObjects.Sprite | null,
    label: CombatLabel,
    options: { reduced?: boolean } = {},
  ): void {
    if (!anchor) return
    const scale = artScale(this.tileSize)
    while (this.texts.size >= COMBAT_TEXT.maxOnScreen) {
      const oldest = this.texts.values().next().value
      if (!oldest) break
      this.texts.delete(oldest)
      this.scene.tweens.killTweensOf(oldest)
      oldest.destroy()
    }
    const slot = this.texts.size % 3
    const startY = anchor.y - anchor.displayHeight - COMBAT_LAYER.badge.liftPx * scale
    const text = this.scene.add
      .text(anchor.x + (slot - 1) * COMBAT_LAYER.spreadPx * scale, startY, label.text, {
        fontFamily: COMBAT_LAYER.fontFamily,
        fontSize: `${COMBAT_LAYER.fontPx}px`,
        fontStyle: 'bold',
        color: label.color,
        stroke: COMBAT_TEXT.stroke,
        strokeThickness: COMBAT_TEXT.strokeWidth,
      })
      .setOrigin(0.5, 1)
      .setScale(scale * (options.reduced ? 1 : label.scale))
      .setDepth(LOBBY_LAYOUT.depth.bubbles + COMBAT_LAYER.depthBoost)
    this.texts.add(text)
    if (label.burst && !options.reduced) {
      this.scene.tweens.add({
        targets: text,
        scale: text.scale * COMBAT_LAYER.burst.scale,
        duration: COMBAT_LAYER.burst.ms,
        yoyo: true,
        ease: 'Quad.easeOut',
      })
    }
    this.scene.tweens.add({
      targets: text,
      y: startY - COMBAT_TEXT.riseTiles * this.tileSize,
      alpha: { from: 1, to: 0 },
      duration: options.reduced ? COMBAT_TEXT.reducedRiseMs : COMBAT_TEXT.riseMs,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        this.texts.delete(text)
        text.destroy()
      },
    })
  }

  badges(entityId: string, badges: readonly StatusBadge[]): void {
    const shown = badges.slice(0, COMBAT_LAYER.badge.rowMax)
    const key = shown.map((badge) => `${badge.type}:${badge.icon}`).join('|')
    const row = this.rows.get(entityId)
    const now = this.scene.time.now
    if (row?.key === key) {
      row.rings.forEach((ring, index) => {
        const next = shown[index]
        if (next) {
          ring.endsAt = now + next.remainingMs
          ring.totalMs = next.totalMs
        }
      })
      return
    }
    this.dropRow(entityId)
    if (shown.length > 0) this.rows.set(entityId, this.buildRow(key, shown, now))
  }

  update(anchorOf: (entityId: string) => Phaser.GameObjects.Sprite | null): void {
    const now = this.scene.time.now
    const scale = artScale(this.tileSize)
    for (const [entityId, row] of this.rows) {
      const anchor = anchorOf(entityId)
      row.container.setVisible(anchor !== null)
      if (!anchor) continue
      row.container
        .setScale(scale)
        .setPosition(anchor.x, anchor.y - anchor.displayHeight - COMBAT_LAYER.badge.liftPx * scale)
        .setDepth(LOBBY_LAYOUT.depth.nameTags + COMBAT_LAYER.depthBoost)
      for (const ring of row.rings) this.drawRing(ring, now)
    }
  }

  clear(): void {
    this.scene.tweens.killTweensOf([...this.texts])
    this.texts.forEach((text) => text.destroy())
    this.texts.clear()
    for (const entityId of [...this.rows.keys()]) this.dropRow(entityId)
  }

  private buildRow(key: string, badges: readonly StatusBadge[], now: number): BadgeRow {
    const { sizePx, gapPx, glyphPx } = COMBAT_LAYER.badge
    const container = this.scene.add.container(0, 0)
    const rings: BadgeRing[] = []
    const width = badges.length * sizePx + (badges.length - 1) * gapPx
    badges.forEach((badge, index) => {
      const x = -width / 2 + index * (sizePx + gapPx) + sizePx / 2
      const base = this.scene.add.graphics()
      this.drawShape(base, badge, x)
      container.add(base)
      const sprite = MOTIF_SPRITE[badge.icon]
      if (sprite === 'none') {
        container.add(
          this.scene.add
            .text(x, 0, COMBAT_LAYER.symbols[badge.type], {
              fontFamily: COMBAT_LAYER.fontFamily,
              fontSize: '11px',
              fontStyle: 'bold',
              color: '#f8fafc',
            })
            .setOrigin(0.5),
        )
      } else {
        const texture = ensureGlyphTexture(this.scene, sprite)
        const image = this.scene.add.image(x, 0, texture.key).setScale(glyphPx / GLYPH_SIZE)
        if (texture.tinted) image.setTint(COMBAT_LAYER.colors.glyph)
        container.add(image)
      }
      const graphics = this.scene.add.graphics()
      container.add(graphics)
      rings.push({
        graphics,
        x,
        polarity: badge.polarity,
        endsAt: now + badge.remainingMs,
        totalMs: badge.totalMs,
      })
    })
    return { key, container, rings }
  }

  private drawShape(graphics: Phaser.GameObjects.Graphics, badge: StatusBadge, x: number): void {
    const { sizePx, corner } = COMBAT_LAYER.badge
    const half = sizePx / 2
    graphics.fillStyle(COMBAT_LAYER.colors.fill, 0.92)
    if (badge.polarity === 'buff') {
      graphics.fillRoundedRect(x - half, -half, sizePx, sizePx, corner)
      return
    }
    graphics.beginPath()
    graphics.moveTo(x, -half - 1)
    graphics.lineTo(x + half + 1, 0)
    graphics.lineTo(x, half + 1)
    graphics.lineTo(x - half - 1, 0)
    graphics.closePath()
    graphics.fillPath()
  }

  private drawRing(ring: BadgeRing, now: number): void {
    const { sizePx, ringWidth } = COMBAT_LAYER.badge
    const left = Math.min(1, Math.max(0, (ring.endsAt - now) / ring.totalMs))
    ring.graphics.clear().lineStyle(ringWidth, COMBAT_LAYER.colors[ring.polarity], 1)
    ring.graphics.beginPath()
    ring.graphics.arc(
      ring.x,
      0,
      sizePx / 2 + 1,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * left,
      false,
    )
    ring.graphics.strokePath()
  }

  private dropRow(entityId: string): void {
    this.rows.get(entityId)?.container.destroy()
    this.rows.delete(entityId)
  }
}

export { LobbyCombatLayer, MOTIF_SPRITE }

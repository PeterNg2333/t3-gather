import type Phaser from 'phaser'
import type { BoardThemeId, DiceRoll } from '../model/game.dto.ts'
import { hkText, type HkTycoonLocale } from '../model/locale.helper.ts'
import { CENTER_DICE_POS } from './board-layout.helper.ts'
import { BOARD_TEXT_COLORS, paletteForTheme } from './board-theme.catalog.ts'

const trayBorderAlpha = (active: boolean, hovered: boolean): number => {
  if (!active) return 0.55
  return hovered ? 1 : 0.92
}

const PIP_LAYOUTS: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  1: [[0, 0]],
  2: [
    [-10, -10],
    [10, 10],
  ],
  3: [
    [-10, -10],
    [0, 0],
    [10, 10],
  ],
  4: [
    [-10, -10],
    [10, -10],
    [-10, 10],
    [10, 10],
  ],
  5: [
    [-10, -10],
    [10, -10],
    [0, 0],
    [-10, 10],
    [10, 10],
  ],
  6: [
    [-10, -11],
    [10, -11],
    [-10, 0],
    [10, 0],
    [-10, 11],
    [10, 11],
  ],
}

class CenterDiceControl {
  private readonly container: Phaser.GameObjects.Container
  private readonly tray: Phaser.GameObjects.Graphics
  private readonly dieLeft: Phaser.GameObjects.Graphics
  private readonly dieRight: Phaser.GameObjects.Graphics
  private readonly caption: Phaser.GameObjects.Text
  private readonly hitZone: Phaser.GameObjects.Zone
  private canRoll = false
  private hovered = false
  private lastRoll: DiceRoll | null = null
  private locale: HkTycoonLocale = 'en'
  private theme: BoardThemeId = 'avengers'
  private pulsePhase = 0

  constructor(
    private readonly scene: Phaser.Scene,
    onRollClick: () => void,
  ) {
    this.container = scene.add.container(CENTER_DICE_POS.x, CENTER_DICE_POS.y).setDepth(22)
    this.tray = scene.add.graphics()
    this.dieLeft = scene.add.graphics({ x: -34, y: -9 })
    this.dieRight = scene.add.graphics({ x: 34, y: -9 })
    this.caption = scene.add
      .text(0, 27, '', {
        fontFamily: 'system-ui, "Microsoft JhengHei", sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: BOARD_TEXT_COLORS.gold,
      })
      .setOrigin(0.5)
    this.hitZone = scene.add.zone(0, 0, 204, 84).setInteractive({ useHandCursor: true })
    this.hitZone.on('pointerover', () => {
      this.hovered = true
      this.drawTray(this.canRoll, 0.8)
    })
    this.hitZone.on('pointerout', () => {
      this.hovered = false
      this.drawTray(this.canRoll, 0)
    })
    this.hitZone.on('pointerdown', () => {
      if (this.canRoll) onRollClick()
    })
    this.container.add([this.tray, this.dieLeft, this.dieRight, this.caption, this.hitZone])
    this.render(null, false, 'en')
  }

  setLocale(locale: HkTycoonLocale): void {
    this.locale = locale
    this.updateCaption()
  }

  setTheme(theme: BoardThemeId): void {
    if (this.theme === theme) return
    this.theme = theme
    this.drawTray(this.canRoll, 0)
    this.drawDie(this.dieLeft, this.lastRoll?.d1 ?? 5)
    this.drawDie(this.dieRight, this.lastRoll?.d2 ?? 3)
  }

  render(roll: DiceRoll | null, canRoll: boolean, locale?: HkTycoonLocale): void {
    this.lastRoll = roll
    this.canRoll = canRoll
    if (locale) this.locale = locale
    this.drawTray(canRoll, 0)
    this.drawDie(this.dieLeft, roll?.d1 ?? 5)
    this.drawDie(this.dieRight, roll?.d2 ?? 3)
    this.updateCaption()
    if (this.hitZone.input) this.hitZone.input.cursor = canRoll ? 'pointer' : 'default'
  }

  playRollBounce(roll: DiceRoll): void {
    this.lastRoll = roll
    this.drawDie(this.dieLeft, roll.d1)
    this.drawDie(this.dieRight, roll.d2)
    this.updateCaption()
    this.scene.tweens.add({
      targets: [this.dieLeft, this.dieRight],
      y: -22,
      angle: { from: -16, to: 16 },
      duration: 130,
      yoyo: true,
      repeat: 1,
      ease: 'Sine.easeInOut',
      onComplete: () => {
        this.dieLeft.setPosition(-34, -9).setAngle(0)
        this.dieRight.setPosition(34, -9).setAngle(0)
      },
    })
  }

  tick(deltaMs: number): void {
    if (!this.canRoll) return
    this.pulsePhase += deltaMs * 0.005
    const pulse = (Math.sin(this.pulsePhase) + 1) * 0.5
    this.drawTray(true, pulse)
  }

  private updateCaption(): void {
    if (this.canRoll) {
      this.caption.setColor(BOARD_TEXT_COLORS.gold)
      this.caption.setText(this.locale === 'tc' ? 'GO! · 擲骰' : 'GO! · ROLL')
      return
    }
    if (this.lastRoll) {
      const { d1, d2, isDoubles } = this.lastRoll
      const totalText = hkText(this.locale, 'diceTotal', { d1, d2, total: d1 + d2 })
      this.caption.setColor(isDoubles ? BOARD_TEXT_COLORS.gold : BOARD_TEXT_COLORS.ivory)
      this.caption.setText(
        isDoubles ? `${totalText} · ${hkText(this.locale, 'doublesBadge')}` : totalText,
      )
      return
    }
    this.caption.setText('')
  }

  private drawTray(active: boolean, pulse: number): void {
    const g = this.tray
    const palette = paletteForTheme(this.theme)
    g.clear()
    g.fillStyle(palette.pixelInk, 0.36)
    g.fillRoundedRect(-96, -38, 200, 84, 14)
    if (active) {
      g.fillStyle(palette.goldBright, 0.22 + pulse * 0.26)
      g.fillRoundedRect(-105, -47, 210, 94, 18)
    }
    g.fillStyle(active ? 0x16a34a : palette.diceTrayFill, 1)
    g.fillRoundedRect(-100, -42, 200, 84, 14)
    g.fillStyle(0xffffff, active ? 0.2 : 0.1)
    g.fillRoundedRect(-96, -39, 192, 26, 10)
    g.lineStyle(2.5, palette.pixelInk, 1)
    g.strokeRoundedRect(-100, -42, 200, 84, 14)
    const borderColor = active ? palette.diceTrayRim : palette.diceTrayIdle
    const borderAlpha = trayBorderAlpha(active, this.hovered)
    g.lineStyle(2, borderColor, borderAlpha)
    g.strokeRoundedRect(-96, -38, 192, 76, 11)
  }

  private drawDie(g: Phaser.GameObjects.Graphics, value: number): void {
    const palette = paletteForTheme(this.theme)
    g.clear()
    g.fillStyle(palette.pixelInk, 0.36)
    g.fillRoundedRect(-18, -18, 40, 40, 7)
    g.fillStyle(palette.ivory, 1)
    g.fillRoundedRect(-20, -20, 40, 40, 7)
    g.fillStyle(0xffffff, 0.9)
    g.fillRect(-16, -18, 32, 3)
    g.fillStyle(palette.ivoryEdge, 1)
    g.fillRect(-16, 15, 32, 3)
    g.lineStyle(2, palette.pixelInk, 1)
    g.strokeRoundedRect(-20, -20, 40, 40, 7)
    const pips = PIP_LAYOUTS[value] ?? PIP_LAYOUTS[1]
    const color = value === 1 ? palette.pipRed : palette.pipDark
    g.fillStyle(color, 1)
    for (const [px, py] of pips) {
      g.fillCircle(px, py, 3.6)
    }
  }
}

export { CenterDiceControl }

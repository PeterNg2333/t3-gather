import type Phaser from 'phaser'
import type { DiceRoll } from '../model/game.dto.ts'
import { CENTER_DICE_POS } from './board-layout.helper.ts'

const PIP_LAYOUTS: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  1: [[0, 0]],
  2: [
    [-9, -9],
    [9, 9],
  ],
  3: [
    [-9, -9],
    [0, 0],
    [9, 9],
  ],
  4: [
    [-9, -9],
    [9, -9],
    [-9, 9],
    [9, 9],
  ],
  5: [
    [-9, -9],
    [9, -9],
    [0, 0],
    [-9, 9],
    [9, 9],
  ],
  6: [
    [-9, -10],
    [9, -10],
    [-9, 0],
    [9, 0],
    [-9, 10],
    [9, 10],
  ],
}

class CenterDiceControl {
  private readonly container: Phaser.GameObjects.Container
  private readonly pill: Phaser.GameObjects.Graphics
  private readonly dieLeft: Phaser.GameObjects.Graphics
  private readonly dieRight: Phaser.GameObjects.Graphics
  private readonly hitZone: Phaser.GameObjects.Zone
  private canRoll = false
  private pulsePhase = 0

  constructor(
    private readonly scene: Phaser.Scene,
    onRollClick: () => void,
  ) {
    this.container = scene.add.container(CENTER_DICE_POS.x, CENTER_DICE_POS.y).setDepth(22)
    this.pill = scene.add.graphics()
    this.dieLeft = scene.add.graphics({ x: -30, y: 0 })
    this.dieRight = scene.add.graphics({ x: 30, y: 0 })
    this.hitZone = scene.add.zone(0, 0, 148, 66).setInteractive({ useHandCursor: true })
    this.hitZone.on('pointerdown', () => {
      if (this.canRoll) onRollClick()
    })
    this.container.add([this.pill, this.dieLeft, this.dieRight, this.hitZone])
    this.render(null, false)
  }

  render(roll: DiceRoll | null, canRoll: boolean): void {
    this.canRoll = canRoll
    this.drawPill(canRoll, 0)
    this.drawDie(this.dieLeft, roll?.d1 ?? 5)
    this.drawDie(this.dieRight, roll?.d2 ?? 3)
    if (this.hitZone.input) this.hitZone.input.cursor = canRoll ? 'pointer' : 'default'
  }

  playRollBounce(roll: DiceRoll): void {
    this.drawDie(this.dieLeft, roll.d1)
    this.drawDie(this.dieRight, roll.d2)
    this.scene.tweens.add({
      targets: [this.dieLeft, this.dieRight],
      y: -12,
      angle: { from: -14, to: 14 },
      duration: 130,
      yoyo: true,
      repeat: 1,
      ease: 'Sine.easeInOut',
      onComplete: () => {
        this.dieLeft.setPosition(-30, 0).setAngle(0)
        this.dieRight.setPosition(30, 0).setAngle(0)
      },
    })
  }

  tick(deltaMs: number): void {
    if (!this.canRoll) return
    this.pulsePhase += deltaMs * 0.005
    const pulse = (Math.sin(this.pulsePhase) + 1) * 0.5
    this.drawPill(true, pulse)
  }

  private drawPill(active: boolean, pulse: number): void {
    const g = this.pill
    g.clear()
    if (active) {
      g.fillStyle(0xfbbf24, 0.14 + pulse * 0.16)
      g.fillRoundedRect(-78, -37, 156, 74, 24)
    }
    g.fillStyle(0x0f2428, 0.88)
    g.fillRoundedRect(-72, -32, 144, 64, 20)
    g.lineStyle(active ? 2.5 : 1.5, active ? 0xfbbf24 : 0x64748b, active ? 0.95 : 0.45)
    g.strokeRoundedRect(-72, -32, 144, 64, 20)
  }

  private drawDie(g: Phaser.GameObjects.Graphics, value: number): void {
    g.clear()
    g.fillStyle(0xffffff, 1)
    g.fillRoundedRect(-21, -21, 42, 42, 9)
    g.lineStyle(1.5, 0xcbd5e1, 1)
    g.strokeRoundedRect(-21, -21, 42, 42, 9)
    const pips = PIP_LAYOUTS[value] ?? PIP_LAYOUTS[1]
    const color = value === 1 ? 0xdc2626 : 0x0f172a
    g.fillStyle(color, 1)
    for (const [px, py] of pips) {
      g.fillCircle(px, py, 3.6)
    }
  }
}

export { CenterDiceControl }

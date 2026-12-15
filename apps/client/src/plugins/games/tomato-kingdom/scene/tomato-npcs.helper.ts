import Phaser from 'phaser'
import type { TomatoUiState } from '@/plugins/games/tomato-kingdom/channel.types.ts'
import {
  COFFEE_CAULDRON_POS,
  DOZING_MUSHROOM_POS,
  FAIRY_RING,
  MUSHROOM_ENCOURAGEMENTS,
  OWL_DESK_POS,
  SQUIRREL_DELIVERY_STUMPS,
  STUMP_SEATS,
} from '@/plugins/games/tomato-kingdom/constants.ts'
import type { TomatoEffectsLayer } from './tomato-effects.helper.ts'

interface TomatoNpcTextures {
  tomatoSprite: string
  owlScribe: string
  coffeeSquirrel: string
  mushroom: string
}

class TomatoNpcCast {
  private readonly spriteShadow: Phaser.GameObjects.Ellipse
  private readonly spriteActor: Phaser.GameObjects.Image
  private readonly owlActor: Phaser.GameObjects.Image
  private readonly squirrelShadow: Phaser.GameObjects.Ellipse
  private readonly squirrelActor: Phaser.GameObjects.Image
  private readonly mushroomActor: Phaser.GameObjects.Image
  private readonly mushroomZzz: Phaser.GameObjects.Text

  private lastSpriteSparkle = 0
  private lastOwlZzz = 0
  private mushroomQuoteIndex = 0
  private mushroomBounce = 0
  private squirrelLegIndex = 0
  private squirrelLegTime = 0

  constructor(
    scene: Phaser.Scene,
    textures: TomatoNpcTextures,
    private readonly effects: TomatoEffectsLayer,
  ) {
    const startX = FAIRY_RING.cx + FAIRY_RING.rx
    const startY = FAIRY_RING.cy
    this.spriteShadow = scene.add.ellipse(startX, startY + 26, 36, 12, 0x3b281a, 0.28).setDepth(19)
    this.spriteActor = scene.add
      .image(startX, startY, textures.tomatoSprite)
      .setDisplaySize(58, 68)
      .setDepth(24)

    scene.add.ellipse(OWL_DESK_POS.x, OWL_DESK_POS.y + 28, 42, 14, 0x3b281a, 0.26).setDepth(19)
    this.owlActor = scene.add
      .image(OWL_DESK_POS.x, OWL_DESK_POS.y, textures.owlScribe)
      .setDisplaySize(60, 67)
      .setDepth(23)

    this.squirrelShadow = scene.add
      .ellipse(COFFEE_CAULDRON_POS.x + 28, COFFEE_CAULDRON_POS.y + 34, 38, 12, 0x3b281a, 0.26)
      .setDepth(19)
    this.squirrelActor = scene.add
      .image(COFFEE_CAULDRON_POS.x + 28, COFFEE_CAULDRON_POS.y + 10, textures.coffeeSquirrel)
      .setDisplaySize(56, 66)
      .setDepth(24)

    scene.add
      .ellipse(DOZING_MUSHROOM_POS.x, DOZING_MUSHROOM_POS.y + 28, 44, 14, 0x3b281a, 0.28)
      .setDepth(19)
    this.mushroomActor = scene.add
      .image(DOZING_MUSHROOM_POS.x, DOZING_MUSHROOM_POS.y, textures.mushroom)
      .setOrigin(0.5, 0.78)
      .setDisplaySize(62, 72)
      .setDepth(25)
      .setInteractive({ useHandCursor: true })

    this.mushroomActor.on('pointerdown', () => {
      const quote =
        MUSHROOM_ENCOURAGEMENTS[this.mushroomQuoteIndex % MUSHROOM_ENCOURAGEMENTS.length]
      this.mushroomQuoteIndex += 1
      this.mushroomBounce = 0.55
      this.effects.spawnBubble(DOZING_MUSHROOM_POS.x - 16, DOZING_MUSHROOM_POS.y - 54, quote, 3.2)
    })

    this.mushroomZzz = scene.add
      .text(DOZING_MUSHROOM_POS.x + 24, DOZING_MUSHROOM_POS.y - 44, 'zZ', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#fff8e6',
        stroke: '#4a3525',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(26)
  }

  update(elapsed: number, dt: number, status: TomatoUiState['status']): void {
    this.updateTomatoSprite(elapsed, dt)
    this.updateOwlScribe(elapsed, status)
    this.updateCoffeeSquirrel(elapsed, dt)
    this.updateDozingMushroom(elapsed, dt)
  }

  private updateTomatoSprite(elapsed: number, dt: number): void {
    const angle = elapsed * 0.42
    const x = FAIRY_RING.cx + Math.cos(angle) * FAIRY_RING.rx
    const groundY = FAIRY_RING.cy + Math.sin(angle) * FAIRY_RING.ry
    const bob = Math.sin(elapsed * 4.5) * 4
    this.spriteActor.setPosition(x, groundY - 22 + bob)
    this.spriteActor.setFlipX(Math.sin(angle) > 0)
    this.spriteActor.setAngle(Math.cos(elapsed * 3.5) * 4)
    this.spriteShadow.setPosition(x, groundY + 12)
    this.spriteShadow.setScale(1 - bob * 0.02, 1)

    this.lastSpriteSparkle += dt
    if (this.lastSpriteSparkle > 1.7) {
      this.lastSpriteSparkle = 0
      this.effects.spawnFloatingGlyph(
        x,
        groundY - 48,
        '✦',
        {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '12px',
          color: '#fff2a6',
          stroke: '#6b4e2b',
          strokeThickness: 2,
        },
        1.1,
        22,
      )
    }
  }

  private updateOwlScribe(elapsed: number, status: TomatoUiState['status']): void {
    if (status === 'break') {
      const breath = 1 + Math.sin(elapsed * 2.2) * 0.025
      this.owlActor.setScale(breath, 2 - breath)
      this.owlActor.setAngle(Math.sin(elapsed * 1.4) * 3)
      if (elapsed - this.lastOwlZzz > 2.4) {
        this.lastOwlZzz = elapsed
        this.effects.spawnFloatingGlyph(
          OWL_DESK_POS.x + 22,
          OWL_DESK_POS.y - 34,
          'z',
          {
            fontFamily: 'system-ui, sans-serif',
            fontSize: '12px',
            fontStyle: 'bold',
            color: '#fff8e6',
            stroke: '#4a3525',
            strokeThickness: 3,
          },
          1.4,
          18,
        )
      }
      return
    }
    const speed = status === 'focus' ? 9 : 2.6
    const amp = status === 'focus' ? 4.5 : 2
    this.owlActor.setAngle(Math.sin(elapsed * speed) * amp)
    this.owlActor.setY(OWL_DESK_POS.y + Math.abs(Math.sin(elapsed * speed * 0.5)) * -2)
  }

  private updateCoffeeSquirrel(elapsed: number, dt: number): void {
    const legDuration = 3.8
    this.squirrelLegTime += dt
    if (this.squirrelLegTime >= legDuration) {
      this.squirrelLegTime -= legDuration
      this.squirrelLegIndex = (this.squirrelLegIndex + 1) % (SQUIRREL_DELIVERY_STUMPS.length * 2)
    }
    const targetSeatIdx =
      SQUIRREL_DELIVERY_STUMPS[
        Math.floor(this.squirrelLegIndex / 2) % SQUIRREL_DELIVERY_STUMPS.length
      ]
    const targetSeat = STUMP_SEATS[targetSeatIdx] ?? STUMP_SEATS[0]
    const goingOut = this.squirrelLegIndex % 2 === 0
    const startX = goingOut ? COFFEE_CAULDRON_POS.x + 26 : targetSeat.x + 36
    const startY = goingOut ? COFFEE_CAULDRON_POS.y + 16 : targetSeat.y + 6
    const endX = goingOut ? targetSeat.x + 36 : COFFEE_CAULDRON_POS.x + 26
    const endY = goingOut ? targetSeat.y + 6 : COFFEE_CAULDRON_POS.y + 16

    const rawT = this.squirrelLegTime / legDuration
    const smoothT = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2
    const x = Phaser.Math.Linear(startX, endX, smoothT)
    const groundY = Phaser.Math.Linear(startY, endY, smoothT)
    const hop = Math.abs(Math.sin(elapsed * 8.5)) * 6
    this.squirrelActor.setPosition(x, groundY - 12 - hop)
    this.squirrelActor.setFlipX(endX < startX)
    this.squirrelShadow.setPosition(x, groundY + 18)
  }

  private updateDozingMushroom(elapsed: number, dt: number): void {
    const baseW = 62 / this.mushroomActor.width
    const baseH = 72 / this.mushroomActor.height
    if (this.mushroomBounce > 0) {
      this.mushroomBounce = Math.max(0, this.mushroomBounce - dt)
      const p = this.mushroomBounce / 0.55
      const bounce = Math.sin(p * Math.PI * 2) * 0.14 * p
      this.mushroomActor.setScale(baseW * (1 - bounce * 0.5), baseH * (1 + bounce))
    } else {
      const breath = Math.sin(elapsed * 2.1) * 0.04
      this.mushroomActor.setScale(baseW * (1 - breath * 0.5), baseH * (1 + breath))
    }
    const float = Math.sin(elapsed * 1.9) * 4
    this.mushroomZzz.setPosition(DOZING_MUSHROOM_POS.x + 24, DOZING_MUSHROOM_POS.y - 44 + float)
    this.mushroomZzz.setAlpha(0.55 + Math.sin(elapsed * 1.9) * 0.35)
  }
}

export { TomatoNpcCast }
export type { TomatoNpcTextures }

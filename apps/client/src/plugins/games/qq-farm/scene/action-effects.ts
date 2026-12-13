import type Phaser from 'phaser'
import type { FarmAssetKey } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { FARM_ASSET_URLS } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { CROP_CATALOG } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import {
  cropName,
  farmText,
  type FarmLocale,
  type FarmTextKey,
} from '@/plugins/games/qq-farm/model/locale.helper.ts'
import type { CropId, FarmAction, FarmActionFeedback } from '@/plugins/games/qq-farm/model/types.ts'

interface EffectOptions {
  x: number
  y: number
  scale: number
  crop: CropId | null
  locale: FarmLocale
  texture(asset: FarmAssetKey): string
  reducedMotion: boolean
  harvest?: { order: number; quantity: number }
}
const PRIMARY_ACTION_LABELS: Partial<Record<FarmAction['type'], FarmTextKey>> = {
  plant: 'planted',
  water: 'watered',
  weed: 'weeded',
  spray: 'sprayed',
  fertilize: 'fertilized',
  plow: 'cleared',
}

const SECONDARY_ACTION_LABELS: Partial<Record<FarmAction['type'], FarmTextKey>> = {
  steal: 'stolen',
  'expand-plot': 'expanded',
  'upgrade-soil': 'upgraded',
}

const ACTION_ASSETS: Partial<Record<FarmAction['type'], FarmAssetKey>> = {
  plant: 'crop-seed',
  water: 'icon-water',
  weed: 'icon-weed',
  spray: 'icon-spray',
  plow: 'icon-shovel',
}

const ACTION_COLORS: Partial<Record<FarmAction['type'], number>> = {
  water: 0xb2edff,
  plant: 0x9b6b40,
  plow: 0x9b6b40,
  spray: 0xc7f2be,
}

const riseAfter = (hold: number) => (progress: number) =>
  1 - (1 - Math.max(0, (progress - hold) / (1 - hold))) ** 3

class FarmActionEffect {
  private readonly options: EffectOptions

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly layer: Phaser.GameObjects.Container,
    private readonly action: FarmAction,
    private readonly feedback: FarmActionFeedback,
    options: EffectOptions,
  ) {
    this.options = { ...options, scale: Math.max(0.7, options.scale) }
  }

  private animate(
    object: Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Visible,
    config: Omit<Phaser.Types.Tweens.TweenBuilderConfig, 'targets'>,
  ): void {
    const stagger = this.options.reducedMotion ? 0 : (this.options.harvest?.order ?? 0) * 40
    if (stagger) object.setVisible(false)
    const tween = this.scene.tweens.add({
      ...config,
      delay: (typeof config.delay === 'number' ? config.delay : 0) + stagger,
      targets: object,
      onStart: () => object.setVisible(true),
      onComplete: () => object.destroy(),
    })
    object.once('destroy', () => tween.remove())
  }

  private label(): string {
    const { action, feedback, options } = this
    if (action.type === 'harvest' && options.crop) {
      const amount = options.harvest?.quantity ?? feedback.floatingText?.match(/\d+/)?.[0] ?? ''
      if ((feedback.harvests?.length ?? 0) > 1) return '+' + amount
      return '+' + amount + ' ' + cropName(options.locale, options.crop)
    }
    const primary = PRIMARY_ACTION_LABELS[action.type]
    if (primary) return farmText(options.locale, primary)
    if (feedback.bittenByDog) return farmText(options.locale, 'bitten')
    return farmText(options.locale, SECONDARY_ACTION_LABELS[action.type] ?? 'pranked')
  }

  private showLabel(): void {
    const { scene, layer, feedback, options } = this
    const { x, y, scale, reducedMotion } = options
    const popup = scene.add
      .text(x, y - 45 * scale, this.label(), {
        fontFamily: 'Trebuchet MS, Segoe UI, sans-serif',
        fontSize: '16px',
        fontStyle: 'bold',
        color: feedback.bittenByDog ? '#ffceab' : '#fff9dc',
        stroke: '#40582e',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setResolution(2)
    layer.add(popup)
    this.animate(popup, {
      y: reducedMotion ? popup.y : popup.y - 42,
      alpha: 0,
      duration: reducedMotion ? 650 : 1350,
      ease: riseAfter(reducedMotion ? 0.77 : 0.37),
    })
  }

  private scatterParticles(water: boolean, color: number): void {
    const { scene, layer, options } = this
    const { x, y, scale } = options
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2
      const particle = scene.add.ellipse(
        x + (water ? ((i % 5) - 2) * 9 * scale : 0),
        y - (water ? 65 * scale : 5),
        water ? 4 : 5,
        water ? 10 : 5,
        color,
        0.95,
      )
      layer.add(particle)
      this.animate(particle, {
        x: x + Math.cos(angle) * (25 + (i % 3) * 10) * scale,
        y: water ? y + 12 : y + Math.sin(angle) * 30 * scale - 18,
        alpha: 0,
        angle: i * 40,
        delay: i * 22,
        duration: 500 + (i % 3) * 100,
        ease: water ? 'Quad.easeIn' : 'Cubic.easeOut',
      })
    }
  }

  private animateActionSprite(): void {
    const { scene, layer, action, options } = this
    const { x, y, scale, texture } = options
    const asset = ACTION_ASSETS[action.type] ?? 'state-fertilizer'
    const sprite =
      action.type === 'plant'
        ? scene.add
            .ellipse(x + 22 * scale, y - 65 * scale, 8 * scale, 13 * scale, 0xf1d192)
            .setAngle(-25)
        : scene.add
            .image(x + 22 * scale, y - 65 * scale, texture(asset))
            .setDisplaySize(44 * scale, 44 * scale)
            .setAngle(-25)
    layer.add(sprite)
    this.animate(sprite, {
      x,
      y: y - 5,
      angle: 30,
      ease: 'Cubic.easeIn',
      alpha: 0,
      delay: 80,
      duration: 750,
    })
  }

  private catchHarvest(): void {
    const { scene, layer, options } = this
    const { x, y, scale, texture } = options
    const batch = (this.feedback.harvests?.length ?? 0) > 1
    const offset = (batch ? 32 : 58) * scale
    const basket = scene.add
      .image(x + offset, y - 34 * scale, texture('basket'))
      .setDisplaySize((batch ? 34 : 48) * scale, (batch ? 34 : 48) * scale)
    layer.add(basket)
    this.animate(basket, {
      y: y - 56 * scale,
      alpha: 0,
      duration: 1070,
      ease: riseAfter(0.67),
    })
    if (!options.crop) return
    const asset =
      `${options.crop}-${`${options.crop}-harvest` in FARM_ASSET_URLS ? 'harvest' : 'mature'}` as FarmAssetKey
    const count = batch ? 1 : 3
    for (let index = 0; index < count; index++) {
      const spread = batch ? 0 : index - 1
      const crop = scene.add
        .image(x + spread * 14 * scale, y - 18 * scale, texture(asset))
        .setDisplaySize(32 * scale, 32 * scale)
      layer.add(crop)
      this.animate(crop, {
        x: x + offset,
        angle: spread * 25,
        onUpdate: () => {
          const t = (crop.x - x - spread * 14 * scale) / (offset - spread * 14 * scale)
          crop.y = y - (18 + 24 * t + 4 * t * (1 - t) * (batch ? 40 : 72)) * scale
          crop.alpha = Math.min(1, (1 - t) * 6)
        },
        delay: index * 90,
        duration: 580,
        ease: 'Linear',
      })
    }
  }

  play(): void {
    const { scene, layer, action, feedback, options } = this
    this.showLabel()
    if (options.reducedMotion || feedback.bittenByDog) return
    const { x, y, scale } = options
    const harvestColor =
      action.type === 'harvest' && options.crop
        ? CROP_CATALOG[options.crop].harvestColor
        : undefined
    const color = harvestColor ?? ACTION_COLORS[action.type] ?? 0xffef9d
    const ring = scene.add
      .ellipse(x, y + 5, 80 * scale, 38 * scale, color, 0.12)
      .setStrokeStyle(3, color, 0.8)
    layer.add(ring)
    this.animate(ring, {
      scaleX: 1.6,
      scaleY: 1.6,
      alpha: 0,
      duration: 650,
      ease: 'Sine.easeOut',
    })
    if ((feedback.harvests?.length ?? 0) < 2) this.scatterParticles(action.type === 'water', color)
    if (action.type === 'harvest' || action.type === 'steal') this.catchHarvest()
    else this.animateActionSprite()
  }
}

const playFarmEffect = (
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  action: FarmAction,
  feedback: FarmActionFeedback,
  options: EffectOptions,
): void => new FarmActionEffect(scene, layer, action, feedback, options).play()

export { playFarmEffect }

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
    object: Phaser.GameObjects.GameObject,
    config: Omit<Phaser.Types.Tweens.TweenBuilderConfig, 'targets'>,
  ): void {
    const tween = this.scene.tweens.add({
      ...config,
      targets: object,
      onComplete: () => object.destroy(),
    })
    object.once('destroy', () => tween.remove())
  }

  private label(): string {
    const { action, feedback, options } = this
    if (action.type === 'harvest' && options.crop) {
      const amount = feedback.floatingText?.match(/\d+/)?.[0] ?? ''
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
      delay: 500,
      duration: reducedMotion ? 150 : 850,
      ease: 'Cubic.easeOut',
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
    const harvesting = action.type === 'harvest' || action.type === 'steal'
    const asset: FarmAssetKey = harvesting
      ? options.crop
        ? (`${options.crop}-${`${options.crop}-harvest` in FARM_ASSET_URLS ? 'harvest' : 'mature'}` as FarmAssetKey)
        : 'basket'
      : (ACTION_ASSETS[action.type] ?? 'state-fertilizer')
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
    const motion = harvesting
      ? { x: x + 55 * scale, y: y - 110 * scale, angle: 18, ease: 'Back.easeIn' }
      : { x, y: y - 5, angle: 30, ease: 'Cubic.easeIn' }
    this.animate(sprite, {
      ...motion,
      alpha: 0,
      delay: 80,
      duration: 750,
    })
  }

  private catchHarvest(): void {
    const { scene, layer, options } = this
    const { x, y, scale, texture } = options
    const basket = scene.add
      .image(x + 64 * scale, y - 78 * scale, texture('basket'))
      .setDisplaySize(42 * scale, 42 * scale)
    layer.add(basket)
    this.animate(basket, {
      y: y - 91 * scale,
      alpha: 0,
      delay: 500,
      duration: 600,
      ease: 'Sine.easeOut',
    })
    if (!options.crop) return
    const asset =
      `${options.crop}-${`${options.crop}-harvest` in FARM_ASSET_URLS ? 'harvest' : 'mature'}` as FarmAssetKey
    for (let index = 0; index < 3; index++) {
      const crop = scene.add
        .image(x + (index - 1) * 14 * scale, y - 18 * scale, texture(asset))
        .setDisplaySize(25 * scale, 25 * scale)
      layer.add(crop)
      this.animate(crop, {
        x: x + 64 * scale,
        y: y - 78 * scale,
        angle: (index - 1) * 25,
        alpha: 0,
        delay: index * 90,
        duration: 580,
        ease: 'Back.easeIn',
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
    this.scatterParticles(action.type === 'water', color)
    this.animateActionSprite()
    if (action.type === 'harvest' || action.type === 'steal') this.catchHarvest()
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

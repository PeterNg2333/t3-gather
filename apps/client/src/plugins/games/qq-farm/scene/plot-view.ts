import Phaser from 'phaser'
import { cropAssetKey } from '@/plugins/games/qq-farm/assets.manifest.ts'
import type { FarmAssetKey } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { canVisitorStealPlot, evaluatePlot } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { plotPosition, type FieldLayout } from './field-layout.helper.ts'
import type { EffectivePlotConditions, PlotState } from '@/plugins/games/qq-farm/model/types.ts'

const FIELD_LAYOUT = {
  tileWidth: 138,
  tileHeight: 72,
  stepX: 70,
  stepY: 36,
} as const

interface PlotViewOptions {
  layout: FieldLayout
  reducedMotion: boolean
  own: boolean
  selected: boolean
  nextExpandable: boolean
  visitorSeat: number | undefined
  now: number
  texture: (asset: FarmAssetKey) => string
  hover: (index: number | null, pointer?: Phaser.Input.Pointer) => void
  select: (index: number) => void
}

const addCrop = (
  scene: Phaser.Scene,
  container: Phaser.GameObjects.Container,
  plot: PlotState,
  conditions: EffectivePlotConditions,
  options: PlotViewOptions,
): void => {
  if (conditions.stage === 'seed') {
    const seeds = scene.add.graphics()
    seeds.fillStyle(0x68472e, 0.4).fillEllipse(0, 1, 30, 14)
    seeds
      .fillStyle(0xe6cd8b)
      .fillEllipse(-8, -1, 5, 3)
      .fillEllipse(1, -5, 5, 3)
      .fillEllipse(8, 2, 5, 3)
    container.add(seeds)
    return
  }
  const asset = cropAssetKey(plot.cropId, conditions.stage)
  if (!asset) return
  const crop = scene.add.image(0, 8, options.texture(asset)).setOrigin(0.5, 0.92)
  crop.setScale(Math.min(74 / crop.width, 98 / crop.height))
  container.add(crop)
  if (!options.reducedMotion && conditions.stage !== 'withered') {
    const tween = scene.tweens.add({
      targets: crop,
      angle: { from: -2, to: 2 },
      duration: 1700 + plot.index * 47,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    })
    crop.once('destroy', () => tween.remove())
  }
  if (conditions.stage !== 'mature') return
  if (!options.own && !canVisitorStealPlot(plot, options.visitorSeat, options.now)) return
  const pill = scene.add.graphics().fillStyle(options.own ? 0xfacc15 : 0xf97316, 0.96)
  pill.fillCircle(28, -54, 11).lineStyle(2, 0xfffbeb).strokeCircle(28, -54, 11)
  container.add(pill)
  container.add(
    scene.add
      .text(28, -54, options.own ? '✓' : '!', {
        fontSize: '13px',
        color: '#3b240b',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setResolution(2),
  )
}

const addPlotMarkers = (
  scene: Phaser.Scene,
  container: Phaser.GameObjects.Container,
  plot: PlotState,
  conditions: EffectivePlotConditions,
  options: PlotViewOptions,
): void => {
  if (options.selected) {
    const ring = scene.add.graphics().lineStyle(2.5, 0xfef08a, 0.9)
    ring.strokePoints(
      [
        new Phaser.Math.Vector2(0, -33),
        new Phaser.Math.Vector2(63, 0),
        new Phaser.Math.Vector2(0, 33),
        new Phaser.Math.Vector2(-63, 0),
      ],
      true,
    )
    container.add(ring)
  }
  if (!plot.unlocked && options.nextExpandable && options.own) {
    container.add(
      scene.add
        .text(0, -8, '+', {
          fontSize: '28px',
          color: '#fef9c3',
          backgroundColor: '#5c3c1ede',
          align: 'center',
          padding: { x: 6, y: 3 },
        })
        .setOrigin(0.5)
        .setResolution(2),
    )
  }
  if (conditions.weeds > 0)
    container.add(scene.add.image(-26, 6, options.texture('state-weeds')).setDisplaySize(34, 34))
  if (conditions.pests > 0)
    container.add(scene.add.image(26, -12, options.texture('state-pests')).setDisplaySize(34, 34))
  if (conditions.dry)
    container.add(scene.add.image(-28, -32, options.texture('state-dry')).setDisplaySize(24, 28))
}

const renderFarmPlot = (
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  plot: PlotState,
  options: PlotViewOptions,
): Phaser.GameObjects.Container => {
  const pos = plotPosition(plot.index, options.layout)
  const container = scene.add.container(pos.x, pos.y).setDepth(pos.y)
  layer.add(container)
  const conditions = evaluatePlot(plot, options.now)
  const tile = scene.add.graphics()
  const diamondPoints = [
    new Phaser.Math.Vector2(0, -33),
    new Phaser.Math.Vector2(64, 0),
    new Phaser.Math.Vector2(0, 33),
    new Phaser.Math.Vector2(-64, 0),
  ]
  if (plot.unlocked) {
    const soilTints = { ordinary: 0xffffff, red: 0xffb093, black: 0x8e8b84, gold: 0xffdf88 }
    container.add(
      scene.add
        .image(0, 0, options.texture('soil-surface'))
        .setDisplaySize(146, 82)
        .setTint(conditions.dry ? 0xdac695 : soilTints[plot.soil]),
    )
  } else {
    tile.lineStyle(2, 0xf4e5aa, 0.65).strokePoints(diamondPoints, true)
    tile.fillStyle(0x56812e, 0.15).fillPoints(diamondPoints, true)
  }
  container.add(tile)
  addCrop(scene, container, plot, conditions, options)
  addPlotMarkers(scene, container, plot, conditions, options)
  const diamond = new Phaser.Geom.Polygon([69, 0, 138, 36, 69, 72, 0, 36])
  const hit = scene.add.zone(0, 0, 138, 72).setInteractive(diamond, Phaser.Geom.Polygon.Contains)
  if (hit.input) hit.input.cursor = 'pointer'
  hit.on('pointerover', (pointer: Phaser.Input.Pointer) => {
    tile.setAlpha(0.85)
    options.hover(plot.index, pointer)
  })
  hit.on('pointerout', () => {
    tile.setAlpha(1)
    options.hover(null)
  })
  hit.on('pointerup', () => options.select(plot.index))
  container.add(hit)
  return container
}

export { FIELD_LAYOUT, plotPosition, addCrop, addPlotMarkers, renderFarmPlot }

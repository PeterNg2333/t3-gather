import Phaser from 'phaser'
import { cropAssetKey } from '@/plugins/games/qq-farm/assets.manifest.ts'
import type { FarmAssetKey } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { canVisitorStealPlot, evaluatePlot } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { FIELD_LAYOUT, plotPosition, type FieldLayout } from './field-layout.helper.ts'
import type { EffectivePlotConditions, PlotState } from '@/plugins/games/qq-farm/model/types.ts'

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
  const cluster = scene.add.container(0, 0)
  let height = 44
  if (conditions.stage === 'sprout') height = 24
  else if (conditions.stage === 'growing') height = 34
  const plants =
    conditions.stage === 'withered'
      ? [{ x: 0, y: 6 }]
      : [
          { x: 0, y: -14 },
          { x: -26, y: -1 },
          { x: 26, y: -1 },
          { x: -13, y: 13 },
          { x: 13, y: 13 },
        ]
  for (const point of plants) {
    const crop = scene.add.image(point.x, point.y, options.texture(asset)).setOrigin(0.5, 0.94)
    crop.setScale(Math.min(32 / crop.width, height / crop.height))
    cluster.add(crop)
  }
  container.add(cluster)
  if (!options.reducedMotion && conditions.stage !== 'withered') {
    const tween = scene.tweens.add({
      targets: cluster,
      angle: { from: -0.7, to: 0.7 },
      duration: 1700 + plot.index * 47,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    })
    cluster.once('destroy', () => tween.remove())
  }
  if (conditions.stage !== 'mature') return
  if (!options.own && !canVisitorStealPlot(plot, options.visitorSeat, options.now)) return
  const badge = scene.add.container(35, -41)
  const glow = scene.add.ellipse(0, 0, 31, 31, 0xffdf72, 0.2)
  const pill = scene.add.graphics().fillStyle(options.own ? 0xfacc15 : 0xf97316, 0.96)
  pill.fillCircle(0, 0, 11).lineStyle(1.5, 0xfffbeb).strokeCircle(0, 0, 11)
  badge.add([glow, pill])
  badge.add(
    scene.add
      .text(0, 0, options.own ? '★' : '!', {
        fontSize: '15px',
        color: '#3b240b',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setResolution(2),
  )
  container.add(badge)
  if (!options.reducedMotion) {
    const float = scene.tweens.add({
      targets: badge,
      y: -46,
      duration: 900 + plot.index * 33,
      ease: 'Sine.easeInOut',
      yoyo: true,
      repeat: -1,
    })
    const shine = scene.tweens.add({
      targets: glow,
      alpha: 0.65,
      scale: 1.2,
      duration: 1050,
      ease: 'Sine.easeInOut',
      yoyo: true,
      repeat: -1,
    })
    badge.once('destroy', () => {
      float.remove()
      shine.remove()
    })
  }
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
        new Phaser.Math.Vector2(0, -31),
        new Phaser.Math.Vector2(62, 0),
        new Phaser.Math.Vector2(0, 31),
        new Phaser.Math.Vector2(-62, 0),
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
    new Phaser.Math.Vector2(0, -32),
    new Phaser.Math.Vector2(64, 0),
    new Phaser.Math.Vector2(0, 32),
    new Phaser.Math.Vector2(-64, 0),
  ]
  if (plot.unlocked) {
    const soilColors = {
      ordinary: 0xa86f3d,
      red: 0xa9553b,
      black: 0x51473f,
      gold: 0xc69a43,
      amethyst: 0x7c4dbd,
      sapphire: 0x2b6cb0,
    }
    const lightFurrow =
      plot.soil === 'black' || plot.soil === 'amethyst' || plot.soil === 'sapphire'
    tile
      .fillStyle(conditions.dry ? 0xb78d59 : soilColors[plot.soil])
      .fillPoints(diamondPoints, true)
    tile.lineStyle(1.5, 0x69462b, 0.75).strokePoints(diamondPoints, true)
    tile.lineStyle(1.2, lightFurrow ? 0x9b866b : 0x6e482c, 0.4)
    for (const offset of [0.2, 0.4, 0.6, 0.8]) {
      tile.lineBetween(-64 + offset * 64, -offset * 32, offset * 64, 32 - offset * 32)
    }
  } else {
    tile.lineStyle(2, 0xf4e5aa, 0.65).strokePoints(diamondPoints, true)
    tile.fillStyle(0x56812e, 0.15).fillPoints(diamondPoints, true)
  }
  container.add(tile)
  addCrop(scene, container, plot, conditions, options)
  addPlotMarkers(scene, container, plot, conditions, options)
  const diamond = new Phaser.Geom.Polygon([64, 0, 128, 32, 64, 64, 0, 32])
  const hit = scene.add
    .zone(0, 0, FIELD_LAYOUT.tileWidth, FIELD_LAYOUT.tileHeight)
    .setInteractive(diamond, Phaser.Geom.Polygon.Contains)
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

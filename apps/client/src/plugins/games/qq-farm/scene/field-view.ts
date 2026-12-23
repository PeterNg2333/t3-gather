import Phaser from 'phaser'
import type { FarmAssetKey } from '@/plugins/games/qq-farm/assets.manifest.ts'
import type { FarmUiSnapshot } from '@/plugins/games/qq-farm/channel.types.ts'
import { PLOT_GRID } from '@/plugins/games/qq-farm/model/constants.ts'
import { canVisitorStealPlot, evaluatePlot } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import type {
  CropId,
  FarmAction,
  FarmActionFeedback,
  PlayerFarm,
  PlotState,
} from '@/plugins/games/qq-farm/model/types.ts'
import { fieldLayout, plotPosition, type FieldLayout } from './field-layout.helper.ts'
import { renderFarmPlot } from './plot-view.ts'
import { playFarmEffect } from './action-effects.ts'

class FarmFieldView {
  private readonly terrain: Phaser.GameObjects.Image
  private readonly field: Phaser.GameObjects.Container
  private readonly effects: Phaser.GameObjects.Container
  private effectsExpireAt = 0
  private snapshot: FarmUiSnapshot | null = null
  private readonly plots = new Map<
    number,
    { container: Phaser.GameObjects.Container; signature: string }
  >()
  private terrainSize = ''
  private layoutSignature = ''
  private layout: FieldLayout = fieldLayout(1280, 720)
  private crops = new Map<number, CropId>()
  private motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  selected = 0
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly me: string,
    private readonly texture: (asset: FarmAssetKey) => string,
    private readonly select: (index: number) => void,
    private readonly displayScale: () => number = () => 1,
  ) {
    this.terrain = scene.add.image(0, 0, texture('meadow-wide')).setOrigin(0)
    this.field = scene.add.container(0, 0)
    this.effects = scene.add.container(0, 0).setDepth(60)
  }
  render(snapshot: FarmUiSnapshot, now: number): void {
    const ownerChanged = this.snapshot?.ownerId !== snapshot.ownerId
    if (ownerChanged) {
      this.selected = 0
      this.crops.clear()
      this.clearEffects()
    }
    this.snapshot = { ...snapshot }
    const farm = snapshot.roomState?.players[snapshot.ownerId]
    const { width, height } = this.scene.scale
    const terrainSize = `${width}:${height}`
    if (this.terrainSize !== terrainSize) {
      this.terrainSize = terrainSize
      this.terrain.setDisplaySize(width, height)
    }
    if (!farm) {
      this.clearEffects()
      this.field.removeAll(true)
      this.plots.clear()
      this.layoutSignature = ''
      return
    }
    this.renderPlots(snapshot, farm, now)
  }

  private renderPlots(snapshot: FarmUiSnapshot, farm: PlayerFarm, now: number): void {
    const { width, height } = this.scene.scale
    const next = farm.plots.findIndex((plot) => !plot.unlocked)
    const plots = farm.plots.filter((plot) => plot.unlocked || plot.index === next)
    const displayScale = this.displayScale()
    const layoutSignature = `${width}:${height}:${plots.length}:${displayScale}`
    const layoutChanged = layoutSignature !== this.layoutSignature
    if (layoutChanged) {
      this.layoutSignature = layoutSignature
      this.layout = fieldLayout(width, height, displayScale)
      this.field.setPosition(this.layout.x, this.layout.y).setScale(this.layout.scale)
    }
    let changed = layoutChanged
    const visible = new Set(plots.map((plot) => plot.index))
    for (const [index, view] of this.plots) {
      if (visible.has(index)) continue
      view.container.destroy()
      this.plots.delete(index)
      changed = true
    }
    const visitorSeat = snapshot.roomState?.players[this.me]?.seat
    for (const plot of plots) {
      if (plot.cropId) this.crops.set(plot.index, plot.cropId)
      const selected = plot.index === this.selected
      const signature = [
        snapshot.ownerId,
        this.motion.matches,
        selected,
        this.appearance(plot, now),
        snapshot.ownerId === this.me || canVisitorStealPlot(plot, visitorSeat, now),
      ].join('|')
      const previous = this.plots.get(plot.index)
      if (previous?.signature === signature) {
        if (layoutChanged) {
          const pos = plotPosition(plot.index, this.layout)
          previous.container.setPosition(pos.x, pos.y).setDepth(pos.y)
        }
        continue
      }
      previous?.container.destroy()
      const container = renderFarmPlot(this.scene, this.field, plot, {
        own: snapshot.ownerId === this.me,
        now,
        selected,
        nextExpandable: plot.index === next,
        visitorSeat,
        texture: this.texture,
        layout: this.layout,
        reducedMotion: this.motion.matches,
        hover: () => undefined,
        select: (index) => {
          this.selected = index
          this.select(index)
        },
      })
      this.plots.set(plot.index, { container, signature })
      changed = true
    }
    if (changed) this.field.sort('depth')
  }
  tick(now: number): void {
    if (this.effectsExpireAt && performance.now() >= this.effectsExpireAt) this.clearEffects()
    if (this.snapshot) this.render(this.snapshot, now)
  }
  moveSelection(index: number, now: number): void {
    const farm = this.snapshot?.roomState?.players[this.snapshot.ownerId]
    const count = farm?.plots.filter((p) => p.unlocked).length ?? 0
    this.selected = Phaser.Math.Clamp(index, 0, Math.min(count, PLOT_GRID.totalPlots - 1))
    if (this.snapshot) this.render(this.snapshot, now)
  }
  get columns(): number {
    return this.layout.columns
  }
  clearEffects(): void {
    this.effectsExpireAt = 0
    this.effects.removeAll(true)
  }
  showFeedback(action: FarmAction, feedback: FarmActionFeedback): void {
    if (!this.snapshot || feedback.tone === 'error') return
    const owner = 'ownerId' in action ? action.ownerId : this.me
    if (owner !== this.snapshot.ownerId) return
    if (feedback.harvests) {
      feedback.harvests.forEach(({ plotIndex, cropId, quantity }, order) => {
        this.plotEffect({ type: 'harvest', plotIndex }, feedback, plotIndex, cropId, {
          order,
          quantity,
        })
      })
    } else if ('plotIndex' in action) {
      const crop =
        action.type === 'plant' ? action.cropId : (this.crops.get(action.plotIndex) ?? null)
      this.plotEffect(action, feedback, action.plotIndex, crop)
    }
  }
  private plotEffect(
    action: FarmAction,
    feedback: FarmActionFeedback,
    index: number,
    crop: CropId | null,
    harvest?: { order: number; quantity: number },
  ): void {
    if (!this.snapshot) return
    const pos = plotPosition(index, this.layout)
    this.effectsExpireAt = performance.now() + 2300
    playFarmEffect(this.scene, this.effects, action, feedback, {
      x: this.field.x + pos.x * this.field.scaleX,
      y: this.field.y + pos.y * this.field.scaleY,
      scale: this.layout.scale,
      crop,
      harvest,
      locale: this.snapshot.locale,
      texture: this.texture,
      reducedMotion: this.motion.matches,
    })
  }
  private appearance(plot: PlotState, now: number): string {
    const { stage, season, dry, weeds, pests } = evaluatePlot(plot, now)
    return [
      plot.cropId,
      stage,
      season,
      dry,
      weeds,
      pests,
      plot.soil,
      plot.unlocked,
      plot.stolenCount,
    ].join(':')
  }
}
export { FarmFieldView }

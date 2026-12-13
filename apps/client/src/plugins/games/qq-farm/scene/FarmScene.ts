import { observeViewActivity, readViewActivity } from '@/shared/helpers/view-activity.helper.ts'
import Phaser from 'phaser'
import { AssetLoader } from '@/engine/kit.ts'
import type { FarmRuntime } from '../farm.sync.ts'
import { FARM_FIELD_ASSETS } from './field-assets.helper.ts'
import type { FarmAssetKey } from '@/plugins/games/qq-farm/assets.manifest.ts'
import type { FarmPanel, FarmUiSnapshot } from '@/plugins/games/qq-farm/channel.types.ts'
import { FARM_ASSET_NAMESPACE } from '@/plugins/games/qq-farm/model/constants.ts'
import { evaluatePlot } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import type { FarmTool, GrowthStage, PlotState } from '@/plugins/games/qq-farm/model/types.ts'
import type { FarmSession } from './farm-session.service.ts'
import type { FarmAction, FarmActionFeedback } from '../model/types.ts'
import { FarmFieldView } from './field-view.ts'
import { resolvePlotAction } from './plot-action.resolver.ts'

class FarmScene extends Phaser.Scene {
  private readonly loader = new AssetLoader()
  private view: FarmFieldView | null = null
  private lastSecond = -1
  private lastDisplayScale = 1
  private fieldCovered = false

  constructor(
    private readonly runtime: FarmRuntime,
    private readonly session: FarmSession,
    private readonly release: () => void,
    private readonly reveal: () => void,
    private readonly displayScale: () => number = () => 1,
  ) {
    super({ key: 'qq-farm-scene' })
  }

  preload(): void {
    this.loader.queueManifest(this, FARM_FIELD_ASSETS, { namespace: FARM_ASSET_NAMESPACE })
  }

  create(): void {
    this.tweens.setLagSmooth()
    this.view = new FarmFieldView(
      this,
      this.runtime.me.uid,
      (asset) => this.textureKey(asset),
      (index) => this.interact(index),
      this.displayScale,
    )
    const resize = (): void => this.render()
    const stopActivity = observeViewActivity((activity) => {
      if (activity === 'active') this.render()
      else this.view?.clearEffects()
    })
    const focus = (): void => this.game.canvas.focus()
    const keyDown = (event: KeyboardEvent): void => this.handleKeyDown(event)
    this.scale.on('resize', resize)
    this.input.on('pointerdown', focus)
    this.input.keyboard?.on('keydown', keyDown)
    const offInteract = this.runtime.channel.on('farm:interact', ({ plotIndex }) =>
      this.interact(plotIndex),
    )
    const offPanel = this.runtime.channel.on(
      'farm:panel-state',
      ({ open, fieldCovered = false }) => {
        this.input.enabled = !open
        if (this.fieldCovered === fieldCovered) return
        this.fieldCovered = fieldCovered
        this.sys.setVisible(!fieldCovered).setActive(!fieldCovered)
        if (fieldCovered) this.view?.clearEffects()
        else this.render()
      },
    )
    this.runtime.channel.emit('farm:request-panel-state', {})
    const shutdown = (): void => {
      this.view = null
      this.release()
      this.scale.off('resize', resize)
      stopActivity()
      offInteract()
      offPanel()
      this.input.off('pointerdown', focus)
      this.input.keyboard?.off('keydown', keyDown)
      this.loader.unloadNamespace(this, FARM_ASSET_NAMESPACE)
      this.events.off(Phaser.Scenes.Events.RENDER, this.reveal)
      this.events.off(Phaser.Scenes.Events.SHUTDOWN, shutdown)
      this.events.off(Phaser.Scenes.Events.DESTROY, shutdown)
    }
    this.events.once(Phaser.Scenes.Events.RENDER, this.reveal)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, shutdown)
    this.events.once(Phaser.Scenes.Events.DESTROY, shutdown)
    this.render()
  }

  update(): void {
    if (this.displayScale() !== this.lastDisplayScale) this.render()
    const now = this.runtime.now()
    const second = Math.floor(now / 1000)
    if (second === this.lastSecond) return
    this.lastSecond = second
    this.view?.tick(now)
  }

  private textureKey(asset: FarmAssetKey): string {
    const resolved = this.loader.resolveRef({ asset }, FARM_ASSET_NAMESPACE)
    return 'texture' in resolved ? resolved.texture : ''
  }

  render(): void {
    if (this.fieldCovered || readViewActivity() !== 'active') return
    this.lastDisplayScale = this.displayScale()
    this.view?.render(this.session.snapshot, this.runtime.now())
  }

  showFeedback(action: FarmAction, result: FarmActionFeedback): void {
    if (!this.fieldCovered && readViewActivity() === 'active')
      this.view?.showFeedback(action, result)
  }

  private interact(index: number): void {
    const snapshot = this.session.snapshot
    const plot = snapshot.roomState?.players[snapshot.ownerId]?.plots[index]
    if (!plot || snapshot.busy) return
    this.view?.moveSelection(index, this.runtime.now())
    const own = snapshot.ownerId === this.runtime.me.uid
    const conditions = evaluatePlot(plot, this.runtime.now())
    const panel = this.interactionPanel(plot, own, snapshot.selectedTool, conditions.stage)
    if (panel) {
      this.runtime.channel.emit('farm:open-panel', { panel, plotIndex: index })
      return
    }
    if (!plot.unlocked) return
    this.dispatchPlotAction(plot, index, snapshot, own, conditions.stage)
  }

  private interactionPanel(
    plot: PlotState,
    own: boolean,
    tool: FarmTool,
    stage: GrowthStage,
  ): FarmPanel {
    if (!own) return null
    if (!plot.unlocked) return 'soil'
    if (stage === 'empty' && tool === 'smart') return 'seeds'
    if (stage === 'empty' && tool === 'plant') {
      const snapshot = this.session.snapshot
      const farm = snapshot.roomState?.players[snapshot.ownerId]
      if ((farm?.seeds[snapshot.selectedSeed] ?? 0) <= 0) return 'seeds'
    }
    if (plot.cropId && !plot.withered && tool === 'shovel') return 'confirm-clear'
    return null
  }

  private dispatchPlotAction(
    plot: PlotState,
    index: number,
    snapshot: FarmUiSnapshot,
    own: boolean,
    stage: GrowthStage,
  ): void {
    const tool =
      snapshot.selectedTool === 'plant' && stage !== 'empty' ? 'smart' : snapshot.selectedTool
    const action = resolvePlotAction(
      plot,
      {
        ownerId: snapshot.ownerId,
        own,
        tool,
        seed: snapshot.selectedSeed,
      },
      this.runtime.now(),
    )
    if (action) void this.session.dispatch(action)
    else this.runtime.channel.emit('farm:open-panel', { panel: 'plot', plotIndex: index })
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (document.activeElement !== this.game.canvas || !this.view || !this.input.enabled) return
    const deltas: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -this.view.columns,
      ArrowDown: this.view.columns,
    }
    if (event.key in deltas) {
      event.preventDefault()
      this.view.moveSelection(this.view.selected + deltas[event.key], this.runtime.now())
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      this.interact(this.view.selected)
    }
  }
}

export { FarmScene }

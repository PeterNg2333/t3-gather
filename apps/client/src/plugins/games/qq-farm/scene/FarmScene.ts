import Phaser from 'phaser'
import { AssetLoader } from '@/engine/kit.ts'
import type { GameRuntimeContext } from '@/kernel/sdk.ts'
import { FARM_ASSET_MANIFEST } from '@/plugins/games/qq-farm/assets.manifest.ts'
import type { FarmAssetKey } from '@/plugins/games/qq-farm/assets.manifest.ts'
import type {
  FarmChannel,
  FarmPanel,
  FarmUiSnapshot,
} from '@/plugins/games/qq-farm/channel.types.ts'
import { FARM_ASSET_NAMESPACE } from '@/plugins/games/qq-farm/model/constants.ts'
import { evaluatePlot } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import type { FarmTool, GrowthStage, PlotState } from '@/plugins/games/qq-farm/model/types.ts'
import { FarmSession } from './farm-session.service.ts'
import { FarmFieldView } from './field-view.ts'
import { resolvePlotAction } from './plot-action.resolver.ts'

class FarmScene extends Phaser.Scene {
  private readonly loader = new AssetLoader()
  private readonly session: FarmSession
  private view: FarmFieldView | null = null
  private lastSecond = -1
  private lastDisplayScale = 1

  constructor(
    private readonly runtime: GameRuntimeContext<FarmChannel>,
    private readonly displayScale: () => number = () => 1,
  ) {
    super({ key: 'qq-farm-scene' })
    this.session = new FarmSession(
      runtime,
      () => this.render(),
      (action, result) => {
        this.view?.showFeedback(action, result)
      },
    )
  }

  preload(): void {
    this.loader.queueManifest(this, FARM_ASSET_MANIFEST, { namespace: FARM_ASSET_NAMESPACE })
  }

  create(): void {
    this.view = new FarmFieldView(
      this,
      this.runtime.me.uid,
      (asset) => this.textureKey(asset),
      (index) => this.interact(index),
      this.displayScale,
    )
    const resize = (): void => this.render()
    const focus = (): void => this.game.canvas.focus()
    const keyDown = (event: KeyboardEvent): void => this.handleKeyDown(event)
    this.scale.on('resize', resize)
    this.input.on('pointerdown', focus)
    this.input.keyboard?.on('keydown', keyDown)
    const offInteract = this.runtime.channel.on('farm:interact', ({ plotIndex }) =>
      this.interact(plotIndex),
    )
    const offPanel = this.runtime.channel.on('farm:panel-state', ({ open }) => {
      this.input.enabled = !open
    })
    const shutdown = (): void => {
      this.session.dispose()
      this.view = null
      this.scale.off('resize', resize)
      offInteract()
      offPanel()
      this.input.off('pointerdown', focus)
      this.input.keyboard?.off('keydown', keyDown)
      this.loader.unloadNamespace(this, FARM_ASSET_NAMESPACE)
      this.events.off(Phaser.Scenes.Events.SHUTDOWN, shutdown)
      this.events.off(Phaser.Scenes.Events.DESTROY, shutdown)
    }
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, shutdown)
    this.events.once(Phaser.Scenes.Events.DESTROY, shutdown)
    this.session.start()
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

  private render(): void {
    this.lastDisplayScale = this.displayScale()
    this.view?.render(this.session.snapshot, this.runtime.now())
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

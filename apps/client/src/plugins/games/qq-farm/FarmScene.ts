import Phaser from 'phaser'
import { AssetLoader } from '@/engine/kit.ts'
import type { Dispose, GameRoom, GameRuntimeContext } from '@/kernel/sdk.ts'
import { FARM_ASSET_MANIFEST, cropAssetKey, soilAssetKey } from './assets.manifest.ts'
import type { FarmAssetKey } from './assets.manifest.ts'
import { CROP_CATALOG, SOIL_CATALOG, getExpansionSpec, nextSoilTier } from './catalog.ts'
import type { FarmChannel, FarmUiSnapshot } from './channel.types.ts'
import { FARM_ASSET_NAMESPACE, PLOT_GRID, T3_TIME_CONFIG } from './constants.ts'
import { applyFarmTransition } from './farm.service.ts'
import {
  canVisitorStealPlot,
  evaluatePlot,
  formatDurationShort,
  isDogActive,
  isDogOwned,
} from './growth.helper.ts'
import { sanitizeRoomId } from './state.dto.ts'
import type { CropId, FarmAction, FarmRoomState, FarmTool, PlayerFarm, PlotState } from './types.ts'

const SCENE_LAYOUT = {
  tileWidth: 138,
  tileHeight: 100,
  stepX: 70,
  stepY: 36,
  gridOffsetY: -62,
  cropWidth: 74,
  cropHeight: 98,
} as const

class FarmScene extends Phaser.Scene {
  private readonly runtime: GameRuntimeContext<FarmChannel>
  private readonly room: GameRoom<FarmRoomState>
  private readonly loader = new AssetLoader()
  private readonly cleanups: Dispose[] = []

  private roomState: FarmRoomState | null = null
  private ownerId: string
  private selectedTool: FarmTool = 'smart'
  private selectedSeed: CropId = 'radish'
  private selectedPlotIndex = 0
  private hoveredPlotIndex: number | null = null
  private busy = false
  private active = false
  private statusMessage = 'Click a plot to tend your farm.'
  private statusTone: 'info' | 'success' | 'warning' | 'error' = 'info'
  private lastStageSignature = ''
  private lastTickSecond = -1

  private background!: Phaser.GameObjects.Image
  private fieldLayer!: Phaser.GameObjects.Container
  private dogLayer!: Phaser.GameObjects.Container
  private effectsLayer!: Phaser.GameObjects.Container
  private tooltip!: Phaser.GameObjects.Text

  constructor(runtime: GameRuntimeContext<FarmChannel>) {
    super({ key: 'qq-farm-scene' })
    this.runtime = runtime
    this.ownerId = runtime.location.playerId ?? runtime.me.uid
    this.room = runtime.openRoom<FarmRoomState>(sanitizeRoomId(runtime.location.roomId))
    this.selectedTool = this.isOwnFarm ? 'smart' : 'steal'
  }

  preload(): void {
    this.loader.queueManifest(this, FARM_ASSET_MANIFEST, { namespace: FARM_ASSET_NAMESPACE })
  }

  create(): void {
    this.active = true
    this.background = this.add.image(0, 0, this.textureKey('background')).setOrigin(0.5)
    this.fieldLayer = this.add.container(0, 0)
    this.dogLayer = this.add.container(0, 0)
    this.effectsLayer = this.add.container(0, 0)

    this.tooltip = this.add
      .text(0, 0, '', {
        fontFamily: 'Trebuchet MS, Segoe UI, sans-serif',
        fontSize: '12px',
        color: '#fefce8',
        backgroundColor: '#292014eb',
        padding: { x: 10, y: 7 },
        lineSpacing: 4,
      })
      .setDepth(50)
      .setVisible(false)
      .setResolution(2)

    this.bindEvents()
    this.renderScene()
    this.emitSnapshot()

    void this.dispatchAction({ type: 'join' })
  }

  update(): void {
    if (!this.active) {
      return
    }
    const now = this.runtime.now()
    const currentSecond = Math.floor(now / 1000)
    if (currentSecond === this.lastTickSecond) {
      return
    }
    this.lastTickSecond = currentSecond

    const signature = this.buildStageSignature(now)
    if (signature !== this.lastStageSignature) {
      this.lastStageSignature = signature
      this.renderScene()
      this.emitSnapshot()
    }
    if (this.hoveredPlotIndex !== null) {
      this.updateTooltip(this.hoveredPlotIndex)
    }
  }

  private get isOwnFarm(): boolean {
    return this.ownerId === this.runtime.me.uid
  }

  private get currentFarm(): PlayerFarm | undefined {
    return this.roomState?.players[this.ownerId]
  }

  private textureKey(asset: FarmAssetKey): string {
    const resolved = this.loader.resolveRef({ asset }, FARM_ASSET_NAMESPACE)
    return 'texture' in resolved ? resolved.texture : ''
  }

  private bindEvents(): void {
    const offRoom = this.room.subscribe(
      (nextState) => {
        if (!this.active) {
          return
        }
        this.roomState = nextState
        this.lastStageSignature = this.buildStageSignature(this.runtime.now())
        this.renderScene()
        this.emitSnapshot()
      },
      (error) => {
        this.setStatus(error.message, 'error')
      },
    )

    const onResize = (): void => this.renderScene()
    this.scale.on('resize', onResize)

    const onPointerMove = (pointer: Phaser.Input.Pointer): void => {
      this.positionTooltip(pointer.x, pointer.y)
    }
    this.input.on('pointermove', onPointerMove)
    this.input.on('pointerdown', () => this.game.canvas.focus())

    const onKeyDown = (event: KeyboardEvent): void => this.handleKeyDown(event)
    this.input.keyboard?.on('keydown', onKeyDown)

    const heartbeatTimer = window.setInterval(() => {
      if (!this.active || this.busy || document.hidden) {
        return
      }
      if (!this.roomState?.players[this.runtime.me.uid]) {
        return
      }
      void this.dispatchAction({ type: 't3-heartbeat' })
    }, T3_TIME_CONFIG.heartbeatIntervalMs)

    const offSync = this.runtime.channel.on('farm:request-sync', () => this.emitSnapshot())
    const offTool = this.runtime.channel.on('farm:set-tool', ({ tool }) => {
      this.selectedTool = tool
      this.emitSnapshot()
    })
    const offSeed = this.runtime.channel.on('farm:set-seed', ({ cropId }) => {
      this.selectedSeed = cropId
      if (this.isOwnFarm) {
        this.selectedTool = 'plant'
      }
      this.emitSnapshot()
    })
    const offOwner = this.runtime.channel.on('farm:set-owner', ({ ownerId }) => {
      if (ownerId === this.ownerId) {
        return
      }
      this.ownerId = ownerId
      this.selectedTool = this.isOwnFarm ? 'smart' : 'steal'
      this.hoveredPlotIndex = null
      this.tooltip.setVisible(false)
      this.statusMessage = this.isOwnFarm
        ? 'Back on your home farm.'
        : 'Visiting a teammate’s farm.'
      this.statusTone = 'info'
      this.renderScene()
      this.emitSnapshot()
    })
    const offDispatch = this.runtime.channel.on('farm:dispatch', ({ action }) => {
      void this.dispatchAction(action)
    })

    this.cleanups.push(offRoom, offSync, offTool, offSeed, offOwner, offDispatch, () => {
      window.clearInterval(heartbeatTimer)
      this.scale.off('resize', onResize)
      this.input.off('pointermove', onPointerMove)
      this.input.keyboard?.off('keydown', onKeyDown)
    })

    const shutdown = (): void => {
      if (!this.active) {
        return
      }
      this.active = false
      this.cleanups.splice(0).forEach((cleanup) => cleanup())
      this.loader.unloadNamespace(this, FARM_ASSET_NAMESPACE)
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, shutdown)
    this.events.once(Phaser.Scenes.Events.DESTROY, shutdown)
  }

  private buildStageSignature(now: number): string {
    const farm = this.currentFarm
    if (!farm) {
      return 'empty'
    }
    const dogState = !isDogOwned(farm.dog)
      ? 'none'
      : `${farm.dog.breed}:${isDogActive(farm.dog, now) ? 'awake' : 'sleep'}`
    const plotSig = farm.plots
      .map((plot) => {
        const cond = evaluatePlot(plot, now)
        return `${plot.unlocked ? 1 : 0}${plot.soil[0]}${cond.stage[0]}${cond.season}${cond.dry ? 1 : 0}${cond.weeds}${cond.pests}${plot.stolenCount}`
      })
      .join('|')
    return `${dogState}:${plotSig}`
  }

  private plotLocalPosition(index: number): { x: number; y: number } {
    const col = index % PLOT_GRID.columns
    const row = Math.floor(index / PLOT_GRID.columns)
    const centerCol = (PLOT_GRID.columns - 1) / 2
    const centerRow = (PLOT_GRID.rows - 1) / 2
    const relCol = col - centerCol
    const relRow = row - centerRow
    return {
      x: (relCol - relRow) * SCENE_LAYOUT.stepX,
      y: (relCol + relRow) * SCENE_LAYOUT.stepY + SCENE_LAYOUT.gridOffsetY,
    }
  }

  private renderScene(): void {
    if (!this.active) {
      return
    }
    const { width, height } = this.scale
    const bgTex = this.textures.get(this.textureKey('background'))
    const bgImg = bgTex?.getSourceImage() as HTMLImageElement | undefined
    if (bgImg && bgImg.width > 0 && bgImg.height > 0) {
      const coverScale = Math.max(width / bgImg.width, height / bgImg.height)
      this.background.setPosition(width / 2, height / 2).setScale(coverScale)
    }

    this.fieldLayer.removeAll(true)
    this.dogLayer.removeAll(true)

    const fieldScale = Phaser.Math.Clamp(
      Math.min((width - 48) / 760, (height - 170) / 420),
      0.42,
      1.32,
    )
    this.fieldLayer.setPosition(width * 0.5, height * 0.58).setScale(fieldScale)
    this.dogLayer.setPosition(width * 0.5, height * 0.58).setScale(fieldScale)

    const farm = this.currentFarm
    if (!farm) {
      return
    }

    const now = this.runtime.now()
    const nextLockedIndex = farm.plots.findIndex((plot) => !plot.unlocked)

    for (const plot of farm.plots) {
      this.renderPlot(plot, now, plot.index === nextLockedIndex)
    }
    this.fieldLayer.sort('depth')
    this.renderGuardDog(farm, now)
  }

  private renderPlot(plot: PlotState, now: number, isNextExpandable: boolean): void {
    const pos = this.plotLocalPosition(plot.index)
    const container = this.add.container(pos.x, pos.y).setDepth(pos.y)
    this.fieldLayer.add(container)

    const tileTexture = this.textureKey(soilAssetKey(plot.soil, plot.unlocked))
    const tile = this.add
      .image(0, 0, tileTexture)
      .setDisplaySize(SCENE_LAYOUT.tileWidth, SCENE_LAYOUT.tileHeight)
    container.add(tile)

    const conditions = evaluatePlot(plot, now)
    if (conditions.dry) {
      tile.setTint(0xd8c3a5)
    }

    if (plot.index === this.selectedPlotIndex) {
      const ring = this.add.graphics()
      ring.lineStyle(2.5, 0xfef08a, 0.9)
      ring.beginPath()
      ring.moveTo(0, -SCENE_LAYOUT.tileHeight * 0.44)
      ring.lineTo(SCENE_LAYOUT.tileWidth * 0.46, 0)
      ring.lineTo(0, SCENE_LAYOUT.tileHeight * 0.44)
      ring.lineTo(-SCENE_LAYOUT.tileWidth * 0.46, 0)
      ring.closePath()
      ring.strokePath()
      container.add(ring)
    }

    if (!plot.unlocked && isNextExpandable && this.isOwnFarm) {
      const spec = getExpansionSpec(plot.index)
      if (spec) {
        const badge = this.add
          .text(0, -8, `Expand\n${spec.cost}c`, {
            fontFamily: 'Trebuchet MS, sans-serif',
            fontSize: '11px',
            color: '#fef9c3',
            backgroundColor: '#5c3c1ede',
            align: 'center',
            padding: { x: 6, y: 3 },
          })
          .setOrigin(0.5)
          .setResolution(2)
        container.add(badge)
      }
    }

    const cropKey = cropAssetKey(plot.cropId, conditions.stage)
    if (cropKey) {
      const cropSprite = this.add
        .image(0, 8, this.textureKey(cropKey))
        .setOrigin(0.5, 0.92)
        .setDisplaySize(SCENE_LAYOUT.cropWidth, SCENE_LAYOUT.cropHeight)
      container.add(cropSprite)

      if (conditions.totalSeasons > 1 && conditions.stage !== 'withered') {
        const seasonBadge = this.add
          .text(-28, -54, `S${conditions.season}/${conditions.totalSeasons}`, {
            fontFamily: 'Trebuchet MS, sans-serif',
            fontSize: '10px',
            fontStyle: 'bold',
            color: '#fef9c3',
            backgroundColor: '#4c1d95dd',
            padding: { x: 4, y: 2 },
          })
          .setOrigin(0.5)
          .setResolution(2)
        container.add(seasonBadge)
      }

      if (conditions.stage === 'mature') {
        const readyForActor = this.isOwnFarm || canVisitorStealPlot(plot, this.runtime.me.uid, now)
        if (readyForActor) {
          const pill = this.add.graphics()
          pill.fillStyle(this.isOwnFarm ? 0xfacc15 : 0xf97316, 0.96)
          pill.fillCircle(28, -54, 11)
          pill.lineStyle(2, 0xfffbeb)
          pill.strokeCircle(28, -54, 11)
          container.add(pill)
          const mark = this.add
            .text(28, -54, this.isOwnFarm ? '✓' : '!', {
              fontFamily: 'Trebuchet MS, sans-serif',
              fontSize: '13px',
              color: '#3b240b',
              fontStyle: 'bold',
            })
            .setOrigin(0.5)
            .setResolution(2)
          container.add(mark)
        }
      }
    }

    if (conditions.weeds > 0) {
      const weeds = this.add.image(-26, 6, this.textureKey('state-weeds')).setDisplaySize(34, 34)
      container.add(weeds)
    }

    if (conditions.pests > 0) {
      const pests = this.add.image(26, -12, this.textureKey('state-pests')).setDisplaySize(34, 34)
      container.add(pests)
    }

    if (conditions.dry) {
      const droplet = this.add.image(-28, -32, this.textureKey('state-dry')).setDisplaySize(24, 28)
      container.add(droplet)
    }

    const diamond = new Phaser.Geom.Polygon([
      SCENE_LAYOUT.tileWidth / 2,
      4,
      SCENE_LAYOUT.tileWidth - 4,
      SCENE_LAYOUT.tileHeight / 2,
      SCENE_LAYOUT.tileWidth / 2,
      SCENE_LAYOUT.tileHeight - 4,
      4,
      SCENE_LAYOUT.tileHeight / 2,
    ])
    const hitZone = this.add
      .zone(0, 0, SCENE_LAYOUT.tileWidth, SCENE_LAYOUT.tileHeight)
      .setInteractive(diamond, Phaser.Geom.Polygon.Contains)
    if (hitZone.input) {
      hitZone.input.cursor = 'pointer'
    }
    container.add(hitZone)

    hitZone.on('pointerover', (pointer: Phaser.Input.Pointer) => {
      tile.setTint(0xfff1a8)
      this.hoveredPlotIndex = plot.index
      this.selectedPlotIndex = plot.index
      this.updateTooltip(plot.index)
      this.positionTooltip(pointer.x, pointer.y)
    })

    hitZone.on('pointerout', () => {
      if (conditions.dry) {
        tile.setTint(0xd8c3a5)
      } else {
        tile.clearTint()
      }
      if (this.hoveredPlotIndex === plot.index) {
        this.hoveredPlotIndex = null
        this.tooltip.setVisible(false)
      }
    })

    hitZone.on('pointerup', () => {
      this.selectedPlotIndex = plot.index
      void this.handlePlotClick(plot)
    })
  }

  private renderGuardDog(farm: PlayerFarm, now: number): void {
    const active = isDogActive(farm.dog, now)
    let dogKey: FarmAssetKey = 'dog-kennel'
    if (farm.dog.breed === 'shiba') {
      dogKey = active ? 'dog-awake' : 'dog-sleeping'
    } else if (farm.dog.breed === 'spotted') {
      dogKey = active ? 'dog-spotted-awake' : 'dog-spotted-sleeping'
    }

    const dogX = -278
    const dogY = -126
    const sprite = this.add
      .image(dogX, dogY, this.textureKey(dogKey))
      .setDisplaySize(108, 108)
      .setInteractive({ useHandCursor: true })
    this.dogLayer.add(sprite)

    const breedLabel = farm.dog.breed === 'spotted' ? 'Spotted Dog (50%)' : 'Shiba (40%)'
    const labelText = !isDogOwned(farm.dog)
      ? this.isOwnFarm
        ? 'Adopt Guard Dog'
        : 'No Guard Dog'
      : active
        ? `${breedLabel} · ${formatDurationShort(farm.dog.fedUntil - now)}`
        : this.isOwnFarm
          ? 'Hungry! Click to Feed'
          : `${breedLabel} Sleeping`

    const badge = this.add
      .text(dogX, dogY + 56, labelText, {
        fontFamily: 'Trebuchet MS, sans-serif',
        fontSize: '11px',
        color: '#fefce8',
        backgroundColor: active ? '#15803ddd' : '#57402bdd',
        padding: { x: 7, y: 3 },
      })
      .setOrigin(0.5)
      .setResolution(2)
    this.dogLayer.add(badge)

    sprite.on('pointerup', () => {
      if (!this.isOwnFarm) {
        this.setStatus(
          active
            ? `${farm.displayName}'s ${breedLabel} is alert! Watch out when stealing.`
            : `${farm.displayName}'s guard dog is asleep.`,
          'info',
        )
        return
      }
      if (!isDogOwned(farm.dog)) {
        this.runtime.channel.emit('farm:open-panel', { panel: 'shop' })
        return
      }
      void this.dispatchAction({ type: 'feed-dog' })
    })
  }

  private async handlePlotClick(plot: PlotState): Promise<void> {
    if (this.busy) {
      return
    }
    const now = this.runtime.now()
    const conditions = evaluatePlot(plot, now)

    if (!this.isOwnFarm) {
      const action = this.resolveVisitorAction(plot, conditions)
      if (!action) {
        return
      }
      await this.dispatchAction(action)
      return
    }

    const action = this.resolveOwnerAction(plot, conditions)
    if (!action) {
      return
    }
    await this.dispatchAction(action)
  }

  private resolveOwnerAction(
    plot: PlotState,
    conditions: ReturnType<typeof evaluatePlot>,
  ): FarmAction | null {
    if (!plot.unlocked) {
      return { type: 'expand-plot', plotIndex: plot.index }
    }

    switch (this.selectedTool) {
      case 'plant':
        return { type: 'plant', plotIndex: plot.index, cropId: this.selectedSeed, autoBuy: true }
      case 'harvest':
        return { type: 'harvest', plotIndex: plot.index }
      case 'shovel':
        return { type: 'plow', plotIndex: plot.index }
      case 'water':
        return { type: 'water', ownerId: this.ownerId, plotIndex: plot.index }
      case 'weed':
        return { type: 'weed', ownerId: this.ownerId, plotIndex: plot.index }
      case 'spray':
        return { type: 'spray', ownerId: this.ownerId, plotIndex: plot.index }
      case 'fertilize-normal':
        return { type: 'fertilize', plotIndex: plot.index, kind: 'normal' }
      case 'fertilize-fast':
        return { type: 'fertilize', plotIndex: plot.index, kind: 'fast' }
      case 'fertilize-instant':
        return { type: 'fertilize', plotIndex: plot.index, kind: 'instant' }
      case 'upgrade-soil':
        return { type: 'upgrade-soil', plotIndex: plot.index }
      default: {
        if (conditions.stage === 'withered') {
          return { type: 'plow', plotIndex: plot.index }
        }
        if (conditions.stage === 'empty') {
          return { type: 'plant', plotIndex: plot.index, cropId: this.selectedSeed, autoBuy: true }
        }
        if (conditions.stage === 'mature') {
          return { type: 'harvest', plotIndex: plot.index }
        }
        if (conditions.pests > 0) {
          return { type: 'spray', ownerId: this.ownerId, plotIndex: plot.index }
        }
        if (conditions.weeds > 0) {
          return { type: 'weed', ownerId: this.ownerId, plotIndex: plot.index }
        }
        if (conditions.dry) {
          return { type: 'water', ownerId: this.ownerId, plotIndex: plot.index }
        }
        const seasonSuffix =
          conditions.totalSeasons > 1
            ? ` (Season ${conditions.season}/${conditions.totalSeasons})`
            : ''
        this.setStatus(
          `${plot.cropId ? CROP_CATALOG[plot.cropId].name : 'Crop'}${seasonSuffix} ready in ${formatDurationShort(conditions.remainingMs)}.`,
          'info',
        )
        return null
      }
    }
  }

  private resolveVisitorAction(
    plot: PlotState,
    conditions: ReturnType<typeof evaluatePlot>,
  ): FarmAction | null {
    if (!plot.unlocked) {
      this.setStatus('This plot is still locked.', 'info')
      return null
    }

    switch (this.selectedTool) {
      case 'water':
        return { type: 'water', ownerId: this.ownerId, plotIndex: plot.index }
      case 'weed':
        return { type: 'weed', ownerId: this.ownerId, plotIndex: plot.index }
      case 'spray':
        return { type: 'spray', ownerId: this.ownerId, plotIndex: plot.index }
      case 'sabotage-weed':
        return { type: 'sabotage-weed', ownerId: this.ownerId, plotIndex: plot.index }
      case 'sabotage-pest':
        return { type: 'sabotage-pest', ownerId: this.ownerId, plotIndex: plot.index }
      default: {
        if (conditions.stage === 'mature') {
          return { type: 'steal', ownerId: this.ownerId, plotIndex: plot.index }
        }
        if (conditions.pests > 0) {
          return { type: 'spray', ownerId: this.ownerId, plotIndex: plot.index }
        }
        if (conditions.weeds > 0) {
          return { type: 'weed', ownerId: this.ownerId, plotIndex: plot.index }
        }
        if (conditions.dry) {
          return { type: 'water', ownerId: this.ownerId, plotIndex: plot.index }
        }
        this.setStatus('Tap a ripe crop to steal, or help water/weed/spray growing plots!', 'info')
        return null
      }
    }
  }

  private async dispatchAction(action: FarmAction): Promise<void> {
    if (this.busy) {
      return
    }
    this.busy = true
    this.emitSnapshot()

    let outcomeFeedback: ReturnType<typeof applyFarmTransition>['feedback'] | null = null
    try {
      await this.room.transact((state, turn) => {
        const result = applyFarmTransition(state, action, turn)
        outcomeFeedback = result.feedback
        return result.state
      })
      if (!this.active) {
        return
      }
      if (outcomeFeedback) {
        const feedback = outcomeFeedback as ReturnType<typeof applyFarmTransition>['feedback']
        if (!feedback.silent) {
          this.statusMessage = feedback.message
          this.statusTone = feedback.tone
          this.runtime.actions.toast(feedback.message, { tone: feedback.tone })
        }
        if (feedback.floatingText && feedback.plotIndex !== undefined) {
          this.spawnFloatingPopup(
            feedback.plotIndex,
            feedback.floatingText,
            feedback.bittenByDog ? '#fca5a5' : '#fef08a',
          )
        }
        if (action.type === 'fertilize') {
          this.spawnSparkleEffect(action.plotIndex)
        }
      }
    } catch (caughtError) {
      if (!this.active) {
        return
      }
      const message = caughtError instanceof Error ? caughtError.message : 'Action failed.'
      this.statusMessage = message
      this.statusTone = 'error'
      this.runtime.actions.toast(message, { tone: 'error' })
    } finally {
      this.busy = false
      if (this.active) {
        this.renderScene()
        this.emitSnapshot()
      }
    }
  }

  private spawnFloatingPopup(plotIndex: number, text: string, color: string): void {
    const pos = this.plotLocalPosition(plotIndex)
    const worldX = this.fieldLayer.x + pos.x * this.fieldLayer.scaleX
    const worldY = this.fieldLayer.y + pos.y * this.fieldLayer.scaleY - 40
    const popup = this.add
      .text(worldX, worldY, text, {
        fontFamily: 'Trebuchet MS, sans-serif',
        fontSize: '18px',
        fontStyle: 'bold',
        color,
      })
      .setOrigin(0.5)
      .setStroke('#3b240b', 4)
      .setDepth(60)
      .setResolution(2)
    this.effectsLayer.add(popup)
    this.tweens.add({
      targets: popup,
      y: worldY - 64,
      alpha: 0,
      duration: 1150,
      ease: 'Cubic.easeOut',
      onComplete: () => popup.destroy(),
    })
  }

  private spawnSparkleEffect(plotIndex: number): void {
    const pos = this.plotLocalPosition(plotIndex)
    const worldX = this.fieldLayer.x + pos.x * this.fieldLayer.scaleX
    const worldY = this.fieldLayer.y + pos.y * this.fieldLayer.scaleY - 20
    const sparkle = this.add
      .image(worldX, worldY, this.textureKey('state-fertilizer'))
      .setDisplaySize(54, 54)
      .setDepth(58)
    this.effectsLayer.add(sparkle)
    this.tweens.add({
      targets: sparkle,
      scaleX: 1.5,
      scaleY: 1.5,
      y: worldY - 32,
      alpha: 0,
      duration: 850,
      ease: 'Sine.easeOut',
      onComplete: () => sparkle.destroy(),
    })
  }

  private updateTooltip(plotIndex: number): void {
    const farm = this.currentFarm
    const plot = farm?.plots[plotIndex]
    if (!plot) {
      this.tooltip.setVisible(false)
      return
    }
    const now = this.runtime.now()
    const cond = evaluatePlot(plot, now)
    const lines: string[] = []

    if (!plot.unlocked) {
      const spec = getExpansionSpec(plot.index)
      lines.push(`Locked Plot #${plot.index + 1}`)
      if (spec) {
        lines.push(`Lv.${spec.unlockLevel} · ${spec.cost} coins  OR  ${spec.voucherCost} Vouchers`)
      }
    } else if (cond.stage === 'withered') {
      lines.push(`Plot #${plot.index + 1} · ${SOIL_CATALOG[plot.soil].name}`)
      lines.push('Withered stubble · Click to plow (+3 XP)')
    } else if (!plot.cropId) {
      lines.push(`Empty Plot #${plot.index + 1} · ${SOIL_CATALOG[plot.soil].name}`)
      const nextSoil = nextSoilTier(plot.soil)
      if (this.isOwnFarm) {
        lines.push(`Click to plant ${CROP_CATALOG[this.selectedSeed].name} (+2 XP)`)
        if (nextSoil) {
          const nextSpec = SOIL_CATALOG[nextSoil]
          lines.push(
            `Upgrade → ${nextSpec.name} (${nextSpec.upgradeCost}c or ${nextSpec.voucherCost} Vouchers)`,
          )
        }
      }
    } else {
      const crop = CROP_CATALOG[plot.cropId]
      const seasonTag = cond.totalSeasons > 1 ? ` · Season ${cond.season}/${cond.totalSeasons}` : ''
      lines.push(`${crop.name}${seasonTag} · ${SOIL_CATALOG[plot.soil].name}`)
      if (cond.stage === 'mature') {
        lines.push(`Ripe! Remaining: ${cond.remainingYield}/${cond.maxYield}`)
        if (this.isOwnFarm) {
          lines.push(
            cond.season < cond.totalSeasons
              ? 'Click to harvest (regrows next season!)'
              : 'Click to harvest',
          )
        } else if (canVisitorStealPlot(plot, this.runtime.me.uid, now)) {
          lines.push(`Stealable (${cond.stealableAmount} above reserve) · Click to steal`)
        } else {
          lines.push('Already visited or owner reserve protected')
        }
      } else {
        lines.push(`Stage: ${cond.stage} · Ready in ${formatDurationShort(cond.remainingMs)}`)
        const issues: string[] = []
        if (cond.dry) issues.push('Dry')
        if (cond.weeds > 0) issues.push(`Weeds ×${cond.weeds}`)
        if (cond.pests > 0) issues.push(`Pests ×${cond.pests}`)
        if (issues.length > 0) {
          lines.push(`Needs care: ${issues.join(' · ')}`)
        }
      }
    }

    this.tooltip.setText(lines.join('\n')).setVisible(true)
  }

  private positionTooltip(pointerX: number, pointerY: number): void {
    if (!this.tooltip.visible) {
      return
    }
    const clampedX = Phaser.Math.Clamp(
      pointerX + 16,
      12,
      this.scale.width - this.tooltip.width - 12,
    )
    const clampedY = Phaser.Math.Clamp(
      pointerY - this.tooltip.height - 14,
      72,
      this.scale.height - 110,
    )
    this.tooltip.setPosition(clampedX, clampedY)
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (document.activeElement !== this.game.canvas) {
      return
    }
    const deltaMap: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -PLOT_GRID.columns,
      ArrowDown: PLOT_GRID.columns,
    }
    if (event.key in deltaMap) {
      event.preventDefault()
      this.selectedPlotIndex = Phaser.Math.Clamp(
        this.selectedPlotIndex + deltaMap[event.key],
        0,
        PLOT_GRID.totalPlots - 1,
      )
      this.hoveredPlotIndex = this.selectedPlotIndex
      this.renderScene()
      this.updateTooltip(this.selectedPlotIndex)
      const pos = this.plotLocalPosition(this.selectedPlotIndex)
      this.positionTooltip(
        this.fieldLayer.x + pos.x * this.fieldLayer.scaleX,
        this.fieldLayer.y + pos.y * this.fieldLayer.scaleY,
      )
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      const plot = this.currentFarm?.plots[this.selectedPlotIndex]
      if (plot) {
        void this.handlePlotClick(plot)
      }
    }
  }

  private setStatus(message: string, tone: 'info' | 'success' | 'warning' | 'error'): void {
    this.statusMessage = message
    this.statusTone = tone
    this.emitSnapshot()
  }

  private emitSnapshot(): void {
    const snapshot: FarmUiSnapshot = {
      roomState: this.roomState,
      ownerId: this.ownerId,
      selectedTool: this.selectedTool,
      selectedSeed: this.selectedSeed,
      busy: this.busy,
      statusMessage: this.statusMessage,
      statusTone: this.statusTone,
      ready: this.active,
    }
    this.runtime.channel.emit('farm:state', snapshot)
  }
}

export { FarmScene }

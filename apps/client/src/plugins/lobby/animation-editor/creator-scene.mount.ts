import { drawCampusPaths } from '../campus.helper.ts'
import Phaser from 'phaser'
import { AssetLoader } from '@/engine/asset-loader.ts'
import { PhaserHost } from '@/engine/host.ts'
import { mountBackgroundScene } from '@/engine/background-scene.helper.ts'
import { LobbyScene } from '@/engine/scenes/LobbyScene.ts'
import { entityPlacement } from '@/engine/scenes/lobby-layout.helper.ts'
import type { LobbySceneConfig } from '@/engine/types.ts'
import {
  appearanceScale,
  wholeBody,
  type AppearanceBody,
} from '@/shared/assets/appearance-size.helper.ts'
import type { KernelContext } from '@/kernel/sdk.ts'
import type { LobbyService } from '../lobby.service.ts'
import { gridCell } from './sprite-sheet.helper.ts'
import { creatorScenePlacement } from './creator-scene.helper.ts'
import type { AssignedFrame, CreatorFacing } from './creator-draft.helper.ts'
import type { LiveSource } from './creator-draft.hook.ts'

interface CreatorSceneInput {
  frame: AssignedFrame | null
  source: LiveSource | null
  facing: CreatorFacing
  mirrored: boolean
  pixelated: boolean
  heightTiles: number
  body: AppearanceBody | null
  behindObject: boolean
}

interface CreatorSceneHandle {
  update(input: CreatorSceneInput): void
  destroy(): void
}

class CreatorOfficeScene extends LobbyScene {
  private readonly previewSize: number
  private readonly previewWorld: LobbySceneConfig['world']
  private inputState: CreatorSceneInput
  private sprite: Phaser.GameObjects.Sprite | null = null
  private readonly textureKeys = new Set<string>()
  private readonly pendingImages = new Map<string, HTMLImageElement>()
  private readonly failedImages = new Set<string>()
  private active = false

  constructor(
    config: LobbySceneConfig,
    input: CreatorSceneInput,
    private readonly onReady: () => void,
    private readonly onError: (message: string) => void,
    assetLoader = new AssetLoader(),
  ) {
    super(config, assetLoader)
    this.previewSize = config.fallbackTheme.tileSize
    this.previewWorld = config.world
    this.inputState = input
  }

  override create(): void {
    super.create()
    drawCampusPaths(this, this.previewSize)
    this.active = true
    this.input.enabled = false
    this.scale.on('resize', this.centerCamera)
    this.events.once('shutdown', this.cleanup)
    this.centerCamera()
    this.syncPreview()
    this.onReady()
  }

  updateInput(input: CreatorSceneInput): void {
    this.inputState = input
    this.syncPreview()
  }

  disposePreview(): void {
    if (this.active) this.cleanup()
  }

  private readonly centerCamera = (): void => {
    if (!this.active) return
    const placement = creatorScenePlacement(this.previewWorld, this.inputState.behindObject)
    const extraHeight = Math.max(0, this.inputState.heightTiles - 1.5) * 32
    this.cameras.main.centerOn(placement.camera.x, placement.camera.y - extraHeight)
  }

  private syncPreview(): void {
    if (!this.active) return
    const state = this.inputState
    const placement = creatorScenePlacement(this.previewWorld, state.behindObject)
    const point = entityPlacement(placement.actor, 32)
    this.centerCamera()
    const source = state.source
    const frame = state.frame
    const crop =
      source && frame && frame.sourceId === source.id
        ? gridCell(source.image.width, source.image.height, source.grid, frame.cellIndex)
        : null
    if (!source || !frame || !crop) {
      this.sprite?.setVisible(false)
      return
    }
    const key = `creator-source-${source.id}`
    if (!this.textures.exists(key)) {
      this.sprite?.setVisible(false)
      this.loadSource(source, key)
      return
    }
    const texture = this.textures.get(key)
    const frameKey = `crop-${crop.x}-${crop.y}-${crop.w}-${crop.h}`
    if (!texture.has(frameKey)) texture.add(frameKey, 0, crop.x, crop.y, crop.w, crop.h)
    texture.setFilter(
      state.pixelated ? Phaser.Textures.FilterMode.NEAREST : Phaser.Textures.FilterMode.LINEAR,
    )
    const body = state.body ?? wholeBody(crop)
    const scale = 32 * appearanceScale(body, state.heightTiles)
    if (!this.sprite) this.sprite = this.add.sprite(point.x, point.y, key, frameKey)
    else this.sprite.setTexture(key, frameKey)
    this.sprite
      .setPosition(point.x, point.y)
      .setDepth(point.depth)
      .setOrigin(0.5, (crop.h - body.foot) / crop.h)
      .setDisplaySize(crop.w * scale, crop.h * scale)
      .setFlipX(state.mirrored)
      .setVisible(true)
  }

  private loadSource(source: LiveSource, key: string): void {
    if (this.pendingImages.has(key) || this.failedImages.has(key)) return
    const image = new Image()
    this.pendingImages.set(key, image)
    image.onload = () => {
      if (!this.active || this.pendingImages.get(key) !== image) return
      this.pendingImages.delete(key)
      image.onload = null
      image.onerror = null
      try {
        this.textures.addImage(key, image)
        this.textureKeys.add(key)
        this.syncPreview()
      } catch {
        this.failedImages.add(key)
        this.onError(`Could not decode ${source.image.name} in the Phaser preview.`)
      }
    }
    image.onerror = () => {
      if (!this.active || this.pendingImages.get(key) !== image) return
      this.pendingImages.delete(key)
      image.onload = null
      image.onerror = null
      this.failedImages.add(key)
      this.onError(`Could not load ${source.image.name} in the Phaser preview.`)
    }
    try {
      image.src = source.image.url
    } catch {
      this.pendingImages.delete(key)
      image.onload = null
      image.onerror = null
      this.failedImages.add(key)
      this.onError(`Could not open ${source.image.name} in the Phaser preview.`)
    }
  }

  private readonly cleanup = (): void => {
    if (!this.active) return
    this.active = false
    this.scale.off('resize', this.centerCamera)
    this.sprite?.destroy()
    this.sprite = null
    for (const image of this.pendingImages.values()) {
      image.onload = null
      image.onerror = null
      image.src = ''
    }
    this.pendingImages.clear()
    for (const key of this.textureKeys) {
      if (this.textures.exists(key)) this.textures.remove(key)
    }
    this.textureKeys.clear()
  }
}

const mountCreatorScene = (
  container: HTMLElement,
  ctx: KernelContext,
  lobby: LobbyService,
  input: CreatorSceneInput,
  onReady: () => void,
  onError: (message: string) => void,
): CreatorSceneHandle => {
  const state = ctx.host.getState()
  const fallbackTheme = state.skins.default?.lobby
  const theme = state.skins[state.skinId]?.lobby ?? fallbackTheme
  if (!theme || !fallbackTheme) throw new Error('The office skin could not be loaded.')
  let latestInput = input
  let scene: CreatorOfficeScene | null = null
  const unmount = mountBackgroundScene(() => {
    const mounted = new CreatorOfficeScene(
      { world: lobby.world, theme, fallbackTheme },
      latestInput,
      onReady,
      onError,
    )
    scene = mounted
    const handle = new PhaserHost(container, {
      scenes: [mounted],
      label: 'Creator office scene preview',
      onError: (error) => onError(error.message),
    })
    void handle.ready.catch(() => {})
    return () => {
      if (scene === mounted) scene = null
      mounted.disposePreview()
      handle.destroy()
    }
  })
  return {
    update(nextInput) {
      latestInput = nextInput
      scene?.updateInput(nextInput)
    },
    destroy: unmount,
  }
}

export { CreatorOfficeScene, mountCreatorScene, type CreatorSceneHandle, type CreatorSceneInput }

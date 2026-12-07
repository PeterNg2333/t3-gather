import type Phaser from 'phaser'
import type { MountFn } from '@/shared/types.ts'
import type { MountPhaserOptions, PhaserHandle, PhaserHostOptions } from './types.ts'

const HOST_CONFIG = {
  defaultBackground: '#101820',
  minCanvasSizePx: 1,
} as const

type PhaserNamespace = typeof Phaser
type PhaserLoader = () => Promise<PhaserNamespace>

const loadPhaserModule: PhaserLoader = async () => {
  const phaserModule = await import('phaser')
  return phaserModule.default
}

class PhaserHost implements PhaserHandle {
  readonly ready: Promise<Phaser.Game>

  private readonly container: HTMLElement
  private readonly options: PhaserHostOptions
  private readonly loadPhaser: PhaserLoader

  private game: Phaser.Game | null = null
  private resizeObserver: ResizeObserver | null = null
  private startupError: Error | null = null
  private isPaused = false
  private isDestroyed = false

  constructor(
    container: HTMLElement,
    options: PhaserHostOptions,
    loadPhaser: PhaserLoader = loadPhaserModule,
  ) {
    this.container = container
    this.options = options
    this.loadPhaser = loadPhaser
    this.ready = this.boot()
  }

  get error(): Error | null {
    return this.startupError
  }

  pause(): void {
    this.isPaused = true
    if (this.game?.isBooted) {
      this.game.pause()
    }
  }

  resume(): void {
    this.isPaused = false
    if (this.game?.isBooted) {
      this.game.resume()
    }
  }

  destroy(): void {
    if (this.isDestroyed) {
      return
    }
    this.isDestroyed = true

    this.resizeObserver?.disconnect()
    this.resizeObserver = null

    if (this.game !== null) {
      this.game.destroy(true)
      this.game = null
    }
  }

  private async boot(): Promise<Phaser.Game> {
    try {
      const phaser = await this.loadPhaser()
      if (this.isDestroyed) {
        return new Promise<Phaser.Game>(() => {})
      }

      return await this.createGameInstance(phaser)
    } catch (caughtError) {
      const normalizedError =
        caughtError instanceof Error ? caughtError : new Error(String(caughtError))
      this.startupError = normalizedError
      this.options.onError?.(normalizedError)
      throw normalizedError
    }
  }

  private createGameInstance(phaser: PhaserNamespace): Promise<Phaser.Game> {
    return new Promise<Phaser.Game>((resolve, reject) => {
      try {
        const config = this.buildGameConfig(phaser, (bootedGame) => {
          this.handlePostBoot(bootedGame, resolve)
        })
        const game = new phaser.Game(config)
        this.game = game
        this.observeContainerResize(game)
      } catch (caughtError) {
        reject(caughtError)
      }
    })
  }

  private buildGameConfig(
    phaser: PhaserNamespace,
    onPostBoot: (game: Phaser.Game) => void,
  ): Phaser.Types.Core.GameConfig {
    const config: Phaser.Types.Core.GameConfig = {
      type: phaser.AUTO,
      parent: this.container,
      width:
        this.options.fixedSize?.width ??
        Math.max(HOST_CONFIG.minCanvasSizePx, this.container.clientWidth),
      height:
        this.options.fixedSize?.height ??
        Math.max(HOST_CONFIG.minCanvasSizePx, this.container.clientHeight),
      backgroundColor: this.options.background ?? HOST_CONFIG.defaultBackground,
      banner: false,
      audio: { noAudio: true },
      scale: { mode: this.options.fixedSize ? phaser.Scale.NONE : phaser.Scale.RESIZE },
      scene: this.options.scenes,
      callbacks: { postBoot: onPostBoot },
    }

    if (this.options.dom === true) {
      config.dom = { createContainer: true }
    }

    return config
  }

  private handlePostBoot(bootedGame: Phaser.Game, resolve: (game: Phaser.Game) => void): void {
    if (this.isDestroyed) {
      bootedGame.destroy(true)
      this.game = null
      return
    }

    this.configureCanvasAccessibility(bootedGame.canvas)
    if (bootedGame.domContainer) {
      bootedGame.domContainer.style.top = '0'
      bootedGame.domContainer.style.left = '0'
    }

    if (this.isPaused) {
      bootedGame.pause()
    }

    resolve(bootedGame)
  }

  private configureCanvasAccessibility(canvas: HTMLCanvasElement): void {
    canvas.tabIndex = 0
    canvas.setAttribute('role', 'application')
    canvas.setAttribute('aria-label', this.options.label)
  }

  private observeContainerResize(game: Phaser.Game): void {
    if (this.options.fixedSize || typeof ResizeObserver === 'undefined') {
      return
    }

    const observer = new ResizeObserver(() => {
      if (this.isDestroyed || !game.isBooted) {
        return
      }
      const width = this.container.clientWidth
      const height = this.container.clientHeight
      if (width > 0 && height > 0) {
        game.scale.resize(width, height)
      }
    })

    observer.observe(this.container)
    this.resizeObserver = observer
  }
}

const mountPhaser =
  <TRuntime>(options: MountPhaserOptions<TRuntime>, loadPhaser?: PhaserLoader): MountFn<TRuntime> =>
  (container, runtime) => {
    const handle = new PhaserHost(
      container,
      {
        scenes: options.scenes(runtime),
        label: options.label,
        background: options.background,
        dom: options.dom,
        fixedSize: options.fixedSize,
        onError: (error) => options.onError?.(error, runtime),
      },
      loadPhaser,
    )

    handle.ready.then(
      () => {
        options.onReady?.(handle, runtime)
      },
      () => {},
    )

    return () => {
      handle.destroy()
    }
  }

export { PhaserHost, mountPhaser }
export type { PhaserLoader }

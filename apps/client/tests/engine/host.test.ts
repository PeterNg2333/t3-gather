import type Phaser from 'phaser'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { PhaserHost, mountPhaser, type PhaserLoader } from '@/engine/host.ts'

interface FakeGameRecord {
  config: Phaser.Types.Core.GameConfig
  instance: {
    isBooted: boolean
    isRunning: boolean
    isPaused: boolean
    renderer: { gl: { getExtension: ReturnType<typeof vi.fn> } } | null
    loop: {
      started: boolean
      sleep: ReturnType<typeof vi.fn>
      wake: ReturnType<typeof vi.fn>
      tick: ReturnType<typeof vi.fn>
    }
    canvas: { tabIndex: number; setAttribute: ReturnType<typeof vi.fn> }
    scale: { dirty: boolean; resize: ReturnType<typeof vi.fn> }
    pause: ReturnType<typeof vi.fn>
    resume: ReturnType<typeof vi.fn>
    destroy: ReturnType<typeof vi.fn>
    step: ReturnType<typeof vi.fn>
  }
  triggerPostBoot(): void
  loseContext: ReturnType<typeof vi.fn>
  cleanupOrder: string[]
}

const createFakePhaserEnvironment = (
  options: { autoBoot?: boolean; throwOnCreate?: Error; webgl?: boolean } = {},
) => {
  const createdGames: FakeGameRecord[] = []
  const autoBoot = options.autoBoot ?? true

  class FakeGame {
    constructor(config: Phaser.Types.Core.GameConfig) {
      if (options.throwOnCreate) {
        throw options.throwOnCreate
      }

      let destroyRequested = false
      const cleanupOrder: string[] = []
      const loseContext = vi.fn(() => cleanupOrder.push('context'))
      const instance: FakeGameRecord['instance'] = {
        isBooted: false,
        isRunning: false,
        isPaused: false,
        renderer: options.webgl ? { gl: { getExtension: vi.fn(() => ({ loseContext })) } } : null,
        loop: {
          started: false,
          sleep: vi.fn(),
          wake: vi.fn(),
          tick: vi.fn(),
        },
        canvas: {
          tabIndex: -1,
          setAttribute: vi.fn(),
        },
        scale: {
          dirty: false,
          resize: vi.fn(),
        },
        pause: vi.fn(() => {
          instance.isPaused = true
        }),
        resume: vi.fn(() => {
          instance.isPaused = false
        }),
        destroy: vi.fn(() => {
          destroyRequested = true
        }),
        step: vi.fn(() => {
          if (!destroyRequested) return
          cleanupOrder.push('renderer')
          instance.loop.started = false
        }),
      }

      const record: FakeGameRecord = {
        config,
        instance,
        loseContext,
        cleanupOrder,
        triggerPostBoot: () => {
          instance.isBooted = true
          instance.isRunning = true
          config.callbacks?.postBoot?.(instance as unknown as Phaser.Game)
          instance.loop.started = true
        },
      }
      createdGames.push(record)

      if (autoBoot) {
        queueMicrotask(() => record.triggerPostBoot())
      }

      return instance as unknown as FakeGame
    }
  }

  const fakeNamespace = {
    AUTO: 0,
    CANVAS: 1,
    Scale: { RESIZE: 3 },
    Game: FakeGame,
  } as unknown as typeof Phaser

  const loadPhaser: PhaserLoader = vi.fn(async () => fakeNamespace)

  return { createdGames, loadPhaser }
}

const createFakeContainer = (width = 640, height = 480) =>
  ({
    clientWidth: width,
    clientHeight: height,
  }) as unknown as HTMLElement

const stubResizeObserver = () => {
  const callbacks: (() => void)[] = []
  const disconnect = vi.fn()
  class FakeResizeObserver {
    constructor(callback: () => void) {
      callbacks.push(callback)
    }
    observe = vi.fn()
    disconnect = disconnect
  }
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  return { resize: () => callbacks.forEach((callback) => callback()), disconnect }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('PhaserHost', () => {
  test('only opted-in scenes use the Canvas renderer', async () => {
    const { createdGames, loadPhaser } = createFakePhaserEnvironment()
    const scene = {} as Phaser.Types.Scenes.SceneType
    const options = { scenes: [scene], label: 'Office map' }
    const office = new PhaserHost(
      createFakeContainer(),
      { ...options, renderer: 'canvas' },
      loadPhaser,
    )
    const game = new PhaserHost(createFakeContainer(), options, loadPhaser)
    await Promise.all([office.ready, game.ready])
    expect(createdGames.map(({ config }) => config.type)).toEqual([1, 0])
    office.destroy()
    game.destroy()
  })

  test('boots Phaser with accessible canvas attributes, dom option, and ResizeObserver', async () => {
    const { resize, disconnect } = stubResizeObserver()

    const { createdGames, loadPhaser } = createFakePhaserEnvironment()
    const container = createFakeContainer(0, 0)
    const scene = {} as Phaser.Types.Scenes.SceneType

    const host = new PhaserHost(
      container,
      {
        scenes: [scene],
        label: 'Team Lobby',
        background: '#112233',
        dom: true,
      },
      loadPhaser,
    )

    await host.ready
    expect(createdGames).toHaveLength(1)

    const [{ config, instance }] = createdGames
    expect(config.width).toBe(1)
    expect(config.height).toBe(1)
    expect(config.backgroundColor).toBe('#112233')
    expect(config.banner).toBe(false)
    expect(config.audio).toEqual({ noAudio: true })
    expect(config.fps).toEqual({ target: 60, limit: 60 })
    expect(config.dom).toEqual({ createContainer: true })
    expect(instance.canvas.tabIndex).toBe(0)
    expect(instance.canvas.setAttribute).toHaveBeenCalledWith('role', 'application')
    expect(instance.canvas.setAttribute).toHaveBeenCalledWith('aria-label', 'Team Lobby')

    Object.assign(container, { clientWidth: 800, clientHeight: 600 })
    resize()
    expect(instance.scale.resize).toHaveBeenCalledWith(800, 600)
    expect(instance.scale.dirty).toBe(false)

    host.destroy()
    host.destroy()
    expect(disconnect).toHaveBeenCalledOnce()
    expect(instance.destroy).toHaveBeenCalledWith(true)
  })

  test('frame-synced resizing keeps the last image until Phaser draws at the new size', async () => {
    const { resize, disconnect } = stubResizeObserver()
    const { createdGames, loadPhaser } = createFakePhaserEnvironment({ autoBoot: false })
    const container = createFakeContainer()
    const host = new PhaserHost(
      container,
      { scenes: [], label: 'Office map', resizeOnFrame: true },
      loadPhaser,
    )
    await Promise.resolve()
    const [game] = createdGames
    const { scale } = game.instance
    resize()
    expect(scale.dirty).toBe(false)
    game.triggerPostBoot()
    await host.ready
    Object.assign(container, { clientHeight: 0 })
    resize()
    expect(scale.dirty).toBe(false)
    Object.assign(container, { clientWidth: 390, clientHeight: 320 })
    resize()
    Object.assign(container, { clientWidth: 1280, clientHeight: 720 })
    resize()
    expect(scale.dirty).toBe(true)
    expect(scale.resize).not.toHaveBeenCalled()
    scale.dirty = false
    host.destroy()
    resize()
    expect(disconnect).toHaveBeenCalledOnce()
    expect(scale.dirty).toBe(false)
  })

  test('supports pause and resume before and after boot', async () => {
    const { createdGames, loadPhaser } = createFakePhaserEnvironment({ autoBoot: false })
    const host = new PhaserHost(createFakeContainer(), { scenes: [], label: 'Lobby' }, loadPhaser)

    host.pause()
    await Promise.resolve()
    createdGames[0].triggerPostBoot()
    await host.ready

    expect(createdGames[0].instance.pause).toHaveBeenCalledOnce()

    host.resume()
    expect(createdGames[0].instance.resume).toHaveBeenCalledOnce()

    host.pause()
    expect(createdGames[0].instance.pause).toHaveBeenCalledTimes(2)
  })

  test('safely handles destroy before Phaser finishes loading or booting', async () => {
    let resolvePhaser: ((value: typeof Phaser) => void) | undefined
    const pendingLoader: PhaserLoader = () =>
      new Promise((resolve) => {
        resolvePhaser = resolve
      })

    const earlyHost = new PhaserHost(
      createFakeContainer(),
      { scenes: [], label: 'StrictMode Early' },
      pendingLoader,
    )
    earlyHost.destroy()

    const { createdGames, loadPhaser } = createFakePhaserEnvironment({ autoBoot: false })
    resolvePhaser?.(await loadPhaser())
    await Promise.resolve()
    expect(createdGames).toHaveLength(0)

    const midBootHost = new PhaserHost(
      createFakeContainer(),
      { scenes: [], label: 'StrictMode MidBoot' },
      loadPhaser,
    )
    await Promise.resolve()
    expect(createdGames).toHaveLength(1)

    midBootHost.destroy()
    expect(createdGames[0].instance.destroy).toHaveBeenCalledWith(true)

    createdGames[0].triggerPostBoot()
    expect(createdGames[0].instance.destroy).toHaveBeenCalledTimes(2)
  })

  test('captures startup errors, notifies onError, and rejects ready', async () => {
    const startupFailure = new Error('WebGL unavailable')
    const { loadPhaser } = createFakePhaserEnvironment({ throwOnCreate: startupFailure })
    const onError = vi.fn()

    const host = new PhaserHost(
      createFakeContainer(),
      { scenes: [], label: 'Broken', onError },
      loadPhaser,
    )

    await expect(host.ready).rejects.toThrow('WebGL unavailable')
    expect(host.error).toBe(startupFailure)
    expect(onError).toHaveBeenCalledWith(startupFailure)
  })

  test('hidden tabs stop the loop and visibility never resumes an explicitly paused host', async () => {
    const documentState = Object.assign(new EventTarget(), {
      hidden: true,
      visibilityState: 'hidden',
    })
    vi.stubGlobal('document', documentState)
    const remove = vi.spyOn(documentState, 'removeEventListener')
    const fake = createFakePhaserEnvironment()
    const host = new PhaserHost(
      createFakeContainer(),
      { scenes: [], label: 'Hidden' },
      fake.loadPhaser,
    )
    await host.ready
    const game = fake.createdGames[0].instance
    expect(game.isPaused).toBe(true)
    expect(game.loop.sleep).toHaveBeenCalledOnce()
    host.resume()
    expect(game.resume).not.toHaveBeenCalled()
    documentState.visibilityState = 'visible'
    documentState.hidden = false
    documentState.dispatchEvent(new Event('visibilitychange'))
    expect(game.resume).toHaveBeenCalledOnce()
    expect(game.loop.wake).toHaveBeenCalledOnce()
    host.pause()
    documentState.dispatchEvent(new Event('visibilitychange'))
    expect(game.resume).toHaveBeenCalledOnce()
    host.destroy()
    expect(remove).toHaveBeenCalledWith('visibilitychange', expect.any(Function))
  })

  test('visible idle sleeps after 360 seconds and input resumes without rebuilding', async () => {
    vi.useFakeTimers()
    const target = Object.assign(new EventTarget(), { hidden: false })
    vi.stubGlobal('document', target)
    const fake = createFakePhaserEnvironment()
    const host = new PhaserHost(
      createFakeContainer(),
      { scenes: [], label: 'Idle' },
      fake.loadPhaser,
    )
    await Promise.resolve()
    vi.runAllTicks()
    await host.ready
    const game = fake.createdGames[0].instance
    vi.advanceTimersByTime(359_999)
    expect(game.isPaused).toBe(false)
    vi.advanceTimersByTime(1)
    expect(game.isPaused).toBe(true)
    expect(game.loop.sleep).toHaveBeenCalledOnce()
    target.dispatchEvent(new Event('pointermove'))
    expect(game.isPaused).toBe(false)
    expect(fake.createdGames).toHaveLength(1)
    host.pause()
    vi.advanceTimersByTime(360_000)
    target.dispatchEvent(new Event('keydown'))
    expect(game.isPaused).toBe(true)
    host.destroy()
    expect(vi.getTimerCount()).toBe(0)
    vi.useRealTimers()
  })

  test('a sleeping game completes Phaser cleanup before releasing its WebGL context', async () => {
    const fake = createFakePhaserEnvironment({ webgl: true })
    const host = new PhaserHost(
      createFakeContainer(),
      { scenes: [], label: 'GPU' },
      fake.loadPhaser,
    )
    await host.ready
    host.pause()
    host.destroy()
    host.destroy()
    const record = fake.createdGames[0]
    expect(record.loseContext).not.toHaveBeenCalled()
    await Promise.resolve()
    expect(record.instance.step).toHaveBeenCalledWith(expect.any(Number), 0)
    expect(record.instance.loop.tick).not.toHaveBeenCalled()
    expect(record.cleanupOrder).toEqual(['renderer', 'context'])
  })
})

describe('mountPhaser', () => {
  test('builds scenes from runtime, calls onReady, and returns a dispose function', async () => {
    const { createdGames, loadPhaser } = createFakePhaserEnvironment()
    const onReady = vi.fn()
    const mount = mountPhaser<{ roomId: string }>(
      {
        scenes: (runtime) => [{ key: runtime.roomId } as unknown as Phaser.Types.Scenes.SceneType],
        label: 'Mini Game',
        fps: 30,
        onReady,
      },
      loadPhaser,
    )

    const dispose = mount(createFakeContainer(), { roomId: 'farm-1' })

    await vi.waitFor(() => {
      expect(onReady).toHaveBeenCalledOnce()
    })
    expect(createdGames).toHaveLength(1)
    expect(createdGames[0].config.scene).toEqual([{ key: 'farm-1' }])
    expect(createdGames[0].config.fps).toEqual({ target: 30, limit: 30 })

    dispose()
    expect(createdGames[0].instance.destroy).toHaveBeenCalledWith(true)
  })
})

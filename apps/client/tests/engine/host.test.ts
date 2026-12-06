import type Phaser from 'phaser'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { PhaserHost, mountPhaser, type PhaserLoader } from '@/engine/host.ts'

interface FakeGameRecord {
  config: Phaser.Types.Core.GameConfig
  instance: {
    isBooted: boolean
    canvas: { tabIndex: number; setAttribute: ReturnType<typeof vi.fn> }
    scale: { resize: ReturnType<typeof vi.fn> }
    pause: ReturnType<typeof vi.fn>
    resume: ReturnType<typeof vi.fn>
    destroy: ReturnType<typeof vi.fn>
  }
  triggerPostBoot(): void
}

const createFakePhaserEnvironment = (
  options: { autoBoot?: boolean; throwOnCreate?: Error } = {},
) => {
  const createdGames: FakeGameRecord[] = []
  const autoBoot = options.autoBoot ?? true

  class FakeGame {
    constructor(config: Phaser.Types.Core.GameConfig) {
      if (options.throwOnCreate) {
        throw options.throwOnCreate
      }

      const instance = {
        isBooted: false,
        canvas: {
          tabIndex: -1,
          setAttribute: vi.fn(),
        },
        scale: {
          resize: vi.fn(),
        },
        pause: vi.fn(),
        resume: vi.fn(),
        destroy: vi.fn(),
      }

      const record: FakeGameRecord = {
        config,
        instance,
        triggerPostBoot: () => {
          instance.isBooted = true
          config.callbacks?.postBoot?.(instance as unknown as Phaser.Game)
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

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('PhaserHost', () => {
  test('boots Phaser with accessible canvas attributes, dom option, and ResizeObserver', async () => {
    const resizeCallbacks: (() => void)[] = []
    const disconnectResize = vi.fn()
    const observeResize = vi.fn()

    class FakeResizeObserver {
      constructor(callback: () => void) {
        resizeCallbacks.push(callback)
      }

      observe = observeResize
      disconnect = disconnectResize
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)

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
    expect(config.dom).toEqual({ createContainer: true })
    expect(instance.canvas.tabIndex).toBe(0)
    expect(instance.canvas.setAttribute).toHaveBeenCalledWith('role', 'application')
    expect(instance.canvas.setAttribute).toHaveBeenCalledWith('aria-label', 'Team Lobby')

    Object.assign(container, { clientWidth: 800, clientHeight: 600 })
    for (const callback of resizeCallbacks) {
      callback()
    }
    expect(instance.scale.resize).toHaveBeenCalledWith(800, 600)

    host.destroy()
    host.destroy()
    expect(disconnectResize).toHaveBeenCalledOnce()
    expect(instance.destroy).toHaveBeenCalledWith(true)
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
})

describe('mountPhaser', () => {
  test('builds scenes from runtime, calls onReady, and returns a dispose function', async () => {
    const { createdGames, loadPhaser } = createFakePhaserEnvironment()
    const onReady = vi.fn()
    const mount = mountPhaser<{ roomId: string }>(
      {
        scenes: (runtime) => [{ key: runtime.roomId } as unknown as Phaser.Types.Scenes.SceneType],
        label: 'Mini Game',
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

    dispose()
    expect(createdGames[0].instance.destroy).toHaveBeenCalledWith(true)
  })
})

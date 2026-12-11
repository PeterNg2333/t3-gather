import { afterEach, describe, expect, test, vi } from 'vitest'
import { createElement, lazy } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as z from 'zod/mini'
import {
  createKernel,
  type AnyGamePlugin,
  type KernelInstance,
  type NoChannel,
  type SyncedGameRuntime,
} from '@/kernel/sdk.ts'
import { GameSurface } from '@/ui/game/GameSurface.tsx'
import { mountGameScene, prepareGameSurface } from '@/ui/game/game-surface.helper.ts'
import { createFakeSession } from '../../kernel/host/session.fixture.ts'

const shell = vi.hoisted(() => ({ kernel: null as KernelInstance | null }))
const kernels: KernelInstance[] = []

vi.mock('@/ui/shell.hooks.ts', () => ({
  useShell: () => {
    if (!shell.kernel) throw new Error('The test kernel has not started.')
    return { kernel: shell.kernel }
  },
}))

const scene = (load: () => Promise<unknown>): Extract<AnyGamePlugin, { layout: 'scene' }> => ({
  kind: 'game',
  id: 'test-game',
  name: 'Test game',
  icon: 'T',
  defaultRoomId: 'main',
  layout: 'scene',
  load,
})

const boot = (game: AnyGamePlugin) => {
  const fake = createFakeSession('alice')
  const kernel = createKernel({ initialSkinId: 'default', session: fake.readable })
  kernels.push(kernel)
  kernel.host.boot([game])
  shell.kernel = kernel
  const runtime = kernel.games.create<NoChannel>({ gameId: game.id, roomId: 'main' })
  if (!runtime) throw new Error('The game runtime has not started.')
  return runtime
}

const mounted = (load: () => Promise<unknown>) => {
  const plugin = scene(load)
  const runtime = boot(plugin)
  const game = prepareGameSurface(plugin)
  if (game.layout !== 'scene') throw new Error('The fixture must load a scene.')
  const container = {} as HTMLElement
  const receive = vi.fn()
  const dispose = mountGameScene(game, container, runtime, receive)
  return { runtime, container, receive, dispose }
}

afterEach(() => {
  kernels.splice(0).forEach((kernel) => kernel.dispose())
  shell.kernel = null
  vi.restoreAllMocks()
})

describe('game surface boundary', () => {
  test('passes every declared runtime capability to a lazy panel through the erased registry', async () => {
    const sync = {
      archetype: 'turn-based' as const,
      room: {
        schemaVersion: 1,
        board: z.strictObject({ round: z.int() }),
        part: z.strictObject({}),
        emptyBoard: () => ({ round: 0 }),
        maxParts: 1,
        partWriters: 'owner-only' as const,
      },
    }
    const View = lazy(async () => ({
      default: (runtime: SyncedGameRuntime<NoChannel, typeof sync>) =>
        createElement('p', null, `${runtime.me.uid}: ${typeof runtime.rooms.open}`),
    }))
    const game: AnyGamePlugin = {
      kind: 'game',
      id: 'test-game',
      name: 'Test game',
      icon: 'T',
      defaultRoomId: 'main',
      layout: 'panel',
      sync,
      View,
    }
    boot(game)
    const element = createElement(GameSurface, {
      game,
      active: { gameId: game.id, roomId: 'main' },
    })
    expect(renderToStaticMarkup(element)).toContain('Loading Test game')
    await Promise.resolve()
    expect(renderToStaticMarkup(element)).toContain('alice: function')
  })

  test.each([null, {}, () => null, { $$typeof: Symbol.for('react.lazy') }])(
    'shows the existing error notice for an invalid panel view %j',
    (View) => {
      const game: AnyGamePlugin = {
        kind: 'game',
        id: 'test-game',
        name: 'Test game',
        icon: 'T',
        defaultRoomId: 'main',
        layout: 'panel',
        View,
      }
      boot(game)
      const html = renderToStaticMarkup(
        createElement(GameSurface, { game, active: { gameId: game.id, roomId: 'main' } }),
      )
      expect(html).toContain('role="alert"')
      expect(html).toContain('Test game failed: The game view must be a lazy React component.')
      expect(html).not.toContain('Your session ended')
    },
  )

  test('validates the overlay before a scene is mounted', () => {
    const mount = vi.fn(() => () => {})
    const plugin = { ...scene(async () => ({ mount })), overlay: {} }
    expect(() => prepareGameSurface(plugin)).toThrow('lazy React component')
    expect(mount).not.toHaveBeenCalled()
    const overlay = lazy(async () => ({ default: () => null }))
    expect(prepareGameSurface({ ...plugin, overlay })).toMatchObject({ overlay })
  })

  test.each([null, {}, { mount: 1 }])(
    'reports an invalid scene module %j without invoking a mount',
    async (module) => {
      const fake = mounted(async () => module)
      await vi.waitFor(() =>
        expect(fake.receive).toHaveBeenCalledWith({
          status: 'error',
          message: 'The game module must export a mount function.',
        }),
      )
      fake.dispose()
    },
  )

  test('requires a scene mount to supply a cleanup function', async () => {
    const fake = mounted(async () => ({ mount: () => undefined }))
    await vi.waitFor(() =>
      expect(fake.receive).toHaveBeenCalledWith({
        status: 'error',
        message: 'The game mount must return a cleanup function.',
      }),
    )
    fake.dispose()
  })

  test('mounts with the original runtime and container and cleans up on exit', async () => {
    const cleanup = vi.fn()
    const mount = vi.fn(() => cleanup)
    const fake = mounted(async () => ({ mount }))
    await vi.waitFor(() => expect(fake.receive).toHaveBeenCalledWith({ status: 'ready' }))
    expect(mount).toHaveBeenCalledWith(fake.container, fake.runtime)
    fake.dispose()
    expect(cleanup).toHaveBeenCalledOnce()
  })

  test('ignores a scene loader that resolves after exit', async () => {
    const pending = Promise.withResolvers<unknown>()
    const mount = vi.fn(() => () => {})
    const fake = mounted(() => pending.promise)
    fake.dispose()
    pending.resolve({ mount })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mount).not.toHaveBeenCalled()
    expect(fake.receive).not.toHaveBeenCalled()
  })

  test('ignores a stale loader rejection and preserves active loader errors', async () => {
    const pending = Promise.withResolvers<unknown>()
    const stale = mounted(() => pending.promise)
    stale.dispose()
    pending.reject(new Error('stale failure'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(stale.receive).not.toHaveBeenCalled()
    const active = mounted(async () => {
      throw new Error('module unavailable')
    })
    await vi.waitFor(() =>
      expect(active.receive).toHaveBeenCalledWith({
        status: 'error',
        message: 'module unavailable',
      }),
    )
    active.dispose()
  })
})

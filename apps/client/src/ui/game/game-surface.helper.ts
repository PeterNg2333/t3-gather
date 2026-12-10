import type { ComponentType, LazyExoticComponent } from 'react'
import type { AnyGamePlugin, Dispose, GameModule, GameRuntimeContext } from '@/kernel/sdk.ts'

type ScenePhase = { status: 'loading' | 'ready' } | { status: 'error'; message: string }

interface SurfaceScene {
  layout: 'scene'
  name: string
  load(): Promise<GameModule>
  overlay?: LazyExoticComponent<ComponentType<{ runtime: GameRuntimeContext }>>
}

type SurfaceGame =
  | SurfaceScene
  | {
      layout: 'panel'
      name: string
      View: LazyExoticComponent<ComponentType<GameRuntimeContext>>
    }

const isLazyObject = (
  value: unknown,
): value is { $$typeof: unknown; _init: unknown; _payload: unknown } => {
  if (typeof value !== 'object' || value === null) return false
  return '$$typeof' in value && '_init' in value && '_payload' in value
}

const isLazyComponent = <TProps>(
  value: unknown,
): value is LazyExoticComponent<ComponentType<TProps>> =>
  isLazyObject(value) &&
  value.$$typeof === Symbol.for('react.lazy') &&
  typeof value._init === 'function'

const lazyComponent = <TProps>(value: unknown): LazyExoticComponent<ComponentType<TProps>> => {
  if (!isLazyComponent<TProps>(value))
    throw new Error('The game view must be a lazy React component.')
  return value
}

const sceneModule = (value: unknown): GameModule => {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('mount' in value) ||
    typeof value.mount !== 'function'
  )
    throw new Error('The game module must export a mount function.')
  const mount = value.mount
  return {
    mount: (container, runtime) => {
      const cleanup: unknown = mount.call(value, container, runtime)
      if (typeof cleanup !== 'function')
        throw new Error('The game mount must return a cleanup function.')
      return () => {
        cleanup()
      }
    },
  }
}

const prepareGameSurface = (game: AnyGamePlugin): SurfaceGame => {
  if (game.layout === 'panel')
    return { layout: 'panel', name: game.name, View: lazyComponent<GameRuntimeContext>(game.View) }
  return {
    layout: 'scene',
    name: game.name,
    load: async () => sceneModule(await game.load()),
    overlay:
      game.overlay === undefined
        ? undefined
        : lazyComponent<{ runtime: GameRuntimeContext }>(game.overlay),
  }
}

const mountGameScene = (
  game: SurfaceScene,
  container: HTMLElement,
  runtime: GameRuntimeContext,
  receive: (phase: ScenePhase) => void,
): Dispose => {
  let cancelled = false
  let unmount: Dispose | null = null
  void game
    .load()
    .then((module) => {
      if (cancelled) return
      unmount = module.mount(container, runtime)
      receive({ status: 'ready' })
    })
    .catch((error: unknown) => {
      if (!cancelled)
        receive({
          status: 'error',
          message: error instanceof Error ? error.message : String(error),
        })
    })
  return () => {
    cancelled = true
    unmount?.()
  }
}

export { mountGameScene, prepareGameSurface }
export type { ScenePhase, SurfaceScene }

import { createGameAssets } from '@/kernel/host/game-assets.service.ts'
import type { GameAssetsPort } from '@/kernel/ports/assets.port.ts'
import type { DataPort } from '@/kernel/ports/data.port.ts'
import type { Dispose, Uid } from '@/shared/types.ts'

interface GameResource {
  close(): Promise<void>
}

class GameResources {
  readonly assets: GameAssetsPort
  private readonly handles = new Set<GameResource>()
  private readonly beforeClose = new Set<() => void | Promise<void>>()
  private disposing = false
  private closed = false

  constructor(data: DataPort, uid: Uid) {
    this.assets = createGameAssets(data, uid)
  }

  assertOpen(): void {
    if (this.closed) throw new Error('This game runtime is closed.')
  }

  own<TResource extends GameResource>(resource: TResource): TResource {
    this.assertOpen()
    const close = resource.close.bind(resource)
    let closing: Promise<void> | null = null
    resource.close = () => {
      if (closing) return closing
      this.handles.delete(resource)
      closing = close()
      return closing
    }
    this.handles.add(resource)
    return resource
  }

  subscribe(start: () => Dispose): Dispose {
    let detach: Dispose | null = null
    let watching = true
    const resource = this.own({
      close: async () => {
        watching = false
        detach?.()
      },
    })
    try {
      detach = start()
      if (!watching) detach()
    } catch (error) {
      void resource.close()
      throw error
    }
    return () => {
      void resource.close()
    }
  }

  beforeDispose(callback: () => void | Promise<void>): Dispose {
    this.assertOpen()
    this.beforeClose.add(callback)
    return () => {
      this.beforeClose.delete(callback)
    }
  }

  dispose(): void {
    if (this.closed || this.disposing) return
    this.disposing = true
    for (const callback of this.beforeClose) {
      try {
        void Promise.resolve(callback()).catch((error: unknown) =>
          console.warn('Game exit action failed', error),
        )
      } catch (error) {
        console.warn('Game exit action failed', error)
      }
    }
    this.beforeClose.clear()
    this.closed = true
    this.assets.dispose()
    for (const handle of [...this.handles])
      void handle
        .close()
        .catch((error: unknown) => console.warn('Game resource close failed', error))
  }
}

export { GameResources }

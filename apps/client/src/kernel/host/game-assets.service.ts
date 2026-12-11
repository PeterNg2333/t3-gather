import { AssetLibraryService } from '@/kernel/host/asset-library.service.ts'
import type { GameAssetLibraryPort, GameAssetsPort } from '@/kernel/ports/assets.port.ts'
import type { DataPort } from '@/kernel/ports/data.port.ts'
import type { AssetKind, AssetSlotId } from '@/shared/data/asset-library.dto.ts'
import type { Dispose, Uid } from '@/shared/types.ts'

class GameAssetLibrary implements GameAssetLibraryPort {
  private readonly library: AssetLibraryService
  private readonly stops = new Set<Dispose>()
  private closed = false

  constructor(
    data: DataPort,
    private readonly actorUid: Uid,
    private readonly ownerUid: Uid,
    private readonly onClose: Dispose,
  ) {
    this.library = new AssetLibraryService(data, ownerUid, () => this.assertWriter())
  }

  readonly get = () => this.library.get()

  readonly subscribe = (listener: () => void): Dispose => {
    if (this.closed) return () => {}
    const stop = this.library.subscribe(listener)
    let listening = true
    const release = () => {
      if (!listening) return
      listening = false
      this.stops.delete(release)
      stop()
    }
    this.stops.add(release)
    return release
  }

  async upload(file: File, kind: AssetKind): Promise<string> {
    this.assertWriter()
    return this.library.upload(file, kind)
  }

  async remove(slotId: AssetSlotId, assetId: string): Promise<void> {
    this.assertWriter()
    return this.library.remove(slotId, assetId)
  }

  dispose(): void {
    if (this.closed) return
    this.closed = true
    for (const stop of [...this.stops]) stop()
    this.library.dispose()
    this.onClose()
  }

  private assertWriter(): void {
    if (this.closed) throw new Error('This asset library is closed.')
    if (this.actorUid !== this.ownerUid)
      throw new Error('Only the owner can change this asset library.')
  }
}

const createGameAssets = (data: DataPort, actorUid: Uid): GameAssetsPort => {
  const libraries = new Set<GameAssetLibraryPort>()
  let closed = false
  return {
    open: (ownerUid) => {
      if (closed) throw new Error('Game assets are closed.')
      const library: GameAssetLibraryPort = new GameAssetLibrary(data, actorUid, ownerUid, () =>
        libraries.delete(library),
      )
      libraries.add(library)
      return library
    },
    dispose: () => {
      if (closed) return
      closed = true
      for (const library of [...libraries]) library.dispose()
    },
  }
}

export { createGameAssets }

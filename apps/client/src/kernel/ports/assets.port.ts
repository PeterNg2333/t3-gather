import type { AssetKind, AssetLibraryDoc, AssetSlotId } from '@/shared/data/asset-library.dto.ts'
import type { Dispose, Uid } from '@/shared/types.ts'

interface GameAssetLibraryState {
  library: AssetLibraryDoc
  loading: boolean
  error: string | null
}

interface GameAssetLibraryPort {
  get(): GameAssetLibraryState
  subscribe(listener: () => void): Dispose
  upload(file: File, kind: AssetKind): Promise<string>
  remove(slotId: AssetSlotId, assetId: string): Promise<void>
  dispose(): void
}

interface GameAssetsPort {
  open(ownerUid: Uid): GameAssetLibraryPort
  dispose(): void
}

export type { GameAssetLibraryPort, GameAssetLibraryState, GameAssetsPort }

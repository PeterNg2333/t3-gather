import { createStore } from 'zustand/vanilla'
import { SERVER_TIME, type DataPort } from '@/kernel/ports/data.port.ts'
import type { Dispose } from '@/shared/types.ts'
import type { AssetKind, AssetLibraryDoc, AssetSlotId } from '@/shared/data/asset-library.dto.ts'
import { addAsset, emptyAssetLibrary, removeAsset } from '@/shared/assets/asset-library.helper.ts'
import { prepareAssetUpload } from '@/shared/assets/upload.helper.ts'

interface AssetLibraryState {
  library: AssetLibraryDoc
  loading: boolean
  error: string | null
}

class AssetLibraryService {
  private readonly store = createStore<AssetLibraryState>()(() => ({
    library: emptyAssetLibrary(),
    loading: true,
    error: null,
  }))
  private stop: Dispose | null = null
  private listeners = 0
  constructor(
    private readonly data: DataPort,
    private readonly uid: string,
    private readonly assertWriter: () => void = () => {},
  ) {}
  private start(): void {
    this.stop ??= this.data.watchDoc(
      { collection: 'assetLibraries', id: this.uid },
      (library) =>
        this.store.setState({
          library: library ?? emptyAssetLibrary(),
          loading: false,
          error: null,
        }),
      (error) => this.store.setState({ loading: false, error: error.message }),
    )
  }
  readonly get = (): AssetLibraryState => this.store.getState()
  readonly subscribe = (listener: () => void): Dispose => {
    this.listeners++
    const stop = this.store.subscribe(listener)
    this.start()
    return () => {
      stop()
      if (--this.listeners === 0) this.dispose()
    }
  }
  async upload(file: File, kind: AssetKind): Promise<string> {
    this.assertWriter()
    const imageUrl = await prepareAssetUpload(file, kind)
    this.assertWriter()
    const assetId = this.data.newId()
    return this.data.transact(async (transaction) => {
      this.assertWriter()
      const ref = { collection: 'assetLibraries' as const, id: this.uid }
      const current = await transaction.get(ref)
      this.assertWriter()
      const next = addAsset(
        current ?? emptyAssetLibrary(),
        {
          id: assetId,
          name: file.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'Untitled',
          kind,
          imageUrl,
        },
        0,
      )
      transaction.set(ref, { ...next.library, updatedAt: SERVER_TIME })
      return assetId
    })
  }
  async remove(slotId: AssetSlotId, assetId: string): Promise<void> {
    this.assertWriter()
    await this.data.transact(async (transaction) => {
      this.assertWriter()
      const ref = { collection: 'assetLibraries' as const, id: this.uid }
      const current = await transaction.get(ref)
      this.assertWriter()
      if (current?.slots[slotId]?.id !== assetId)
        throw new Error('This asset changed in another tab. Refresh your selection and try again.')
      transaction.set(ref, {
        ...removeAsset(current ?? emptyAssetLibrary(), slotId, 0),
        updatedAt: SERVER_TIME,
      })
    })
  }
  dispose(): void {
    this.stop?.()
    this.stop = null
  }
}

export { AssetLibraryService }
export type { AssetLibraryState }

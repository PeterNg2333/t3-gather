import type { Dispose, KernelContext, SessionPort, StoredDoc } from '@/kernel/sdk.ts'
import { resolveAsset } from '@/shared/assets/asset-library.helper.ts'
import type { AssetLibraryDoc } from '@/shared/data/asset-library.dto.ts'
import type { SceneObjectDoc } from '@/shared/data/scene-object.dto.ts'
import type { LobbyLayout } from '@/shared/lobby/layout.dto.ts'
import { applySceneObjects } from './scene-objects.helper.ts'

const SCENE_ARTWORK = { objectLimit: 64 } as const

class SceneArtwork {
  private docs: readonly StoredDoc<SceneObjectDoc>[] = []
  private readonly libraries = new Map<string, AssetLibraryDoc>()
  private readonly libraryStops = new Map<string, Dispose>()
  private stopDocs: Dispose = () => {}
  private skinId: string | null = null
  private session: SessionPort | null = null

  constructor(
    private readonly ctx: Pick<KernelContext, 'host'>,
    private readonly changed: () => void,
  ) {}

  get objects(): readonly StoredDoc<SceneObjectDoc>[] {
    return this.docs
  }

  follow(session: SessionPort | null, skinId: string): boolean {
    if (skinId === this.skinId) return false
    this.dispose()
    this.libraryStops.clear()
    this.libraries.clear()
    this.skinId = skinId
    this.session = session
    const cleared = this.docs.length > 0
    this.docs = []
    if (!session) return cleared
    this.stopDocs = session.data.watchQuery(
      {
        collection: 'sceneObjects',
        where: [
          { field: 'skinId', op: '==', value: skinId },
          { field: 'enabled', op: '==', value: true },
        ],
        limit: SCENE_ARTWORK.objectLimit,
      },
      (documents) => {
        if (this.session?.presence !== session.presence || this.skinId !== skinId) return
        if (!documents.length && !this.docs.length) return
        this.docs = documents
        this.followLibraries(session)
        this.changed()
      },
      () => this.ctx.host.toast('Shared scene artwork could not be loaded.', { tone: 'error' }),
    )
    return cleared
  }

  reset(): void {
    this.skinId = null
  }

  apply(base: LobbyLayout): LobbyLayout {
    return applySceneObjects(
      base,
      this.docs.map((doc) => ({
        ...doc,
        data: {
          ...doc.data,
          ...(doc.data.assetId
            ? {
                imageUrl: resolveAsset(
                  this.libraries.get(doc.data.assetOwnerId ?? ''),
                  doc.data.assetId,
                )?.imageUrl,
              }
            : {}),
        },
      })),
    )
  }

  dispose(): void {
    this.stopDocs()
    this.stopDocs = () => {}
    this.libraryStops.forEach((stop) => stop())
  }

  private followLibraries(session: SessionPort): void {
    const wanted = new Set(
      this.docs.flatMap(({ data }) => (data.assetOwnerId ? [data.assetOwnerId] : [])),
    )
    for (const [id, stop] of this.libraryStops)
      if (!wanted.has(id)) {
        stop()
        this.libraryStops.delete(id)
        this.libraries.delete(id)
      }
    for (const id of wanted)
      if (!this.libraryStops.has(id))
        this.libraryStops.set(
          id,
          session.data.watchDoc(
            { collection: 'assetLibraries', id },
            (library) => this.receiveLibrary(session, id, library),
            () => this.ctx.host.toast('Scene artwork could not be loaded.', { tone: 'error' }),
          ),
        )
  }

  private receiveLibrary(session: SessionPort, id: string, library: AssetLibraryDoc | null): void {
    if (this.session?.data !== session.data) return
    const previous = this.libraries.get(id)
    const changed = this.docs.some(
      ({ data }) =>
        data.assetOwnerId === id &&
        resolveAsset(previous, data.assetId)?.imageUrl !==
          resolveAsset(library, data.assetId)?.imageUrl,
    )
    if (library) this.libraries.set(id, library)
    else this.libraries.delete(id)
    if (changed) this.changed()
  }
}

export { SceneArtwork }

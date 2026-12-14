import { createStore, type StoreApi } from 'zustand/vanilla'
import type { DataPort, StoredDoc } from '@/kernel/ports/data.port.ts'
import type { Roster } from '@/kernel/ports/presence.port.ts'
import type { SessionPort } from '@/kernel/ports/session.port.ts'
import type { Teammate } from '@/kernel/types.ts'
import type { MemberDoc } from '@/shared/data/member.dto.ts'
import type { Dispose, Readable, Uid } from '@/shared/types.ts'
import type { AssetLibraryDoc } from '@/shared/data/asset-library.dto.ts'
import { resolveAsset } from '@/shared/assets/asset-library.helper.ts'

const compareTeammates = (first: Teammate, second: Teammate): number =>
  Number(second.isSelf) - Number(first.isSelf) ||
  Number(second.online) - Number(first.online) ||
  first.displayName.localeCompare(second.displayName)

const buildTeam = (
  members: readonly StoredDoc<MemberDoc>[],
  roster: Roster,
  selfUid: Uid,
  libraries: ReadonlyMap<string, AssetLibraryDoc> = new Map(),
): Teammate[] =>
  members
    .map(({ id, data }) => ({
      uid: id,
      displayName: data.displayName,
      statusText: data.statusText ?? '',
      avatar: {
        ...data.avatar,
        ...(data.avatar.assetId
          ? { customImageUrl: resolveAsset(libraries.get(id), data.avatar.assetId)?.imageUrl }
          : {}),
        ...(data.avatar.actionAssetId
          ? {
              customActionImageUrl: resolveAsset(libraries.get(id), data.avatar.actionAssetId)
                ?.imageUrl,
            }
          : {}),
        ...(data.avatar.mountAssetId
          ? {
              customMountImageUrl: resolveAsset(libraries.get(id), data.avatar.mountAssetId)
                ?.imageUrl,
            }
          : {}),
      },
      appearanceRef: data.appearanceRef,
      appearanceHeightTiles: data.appearanceHeightTiles,
      online: roster[id]?.online ?? false,
      location: roster[id]?.location ?? null,
      t3Active: roster[id]?.online === true && roster[id]?.t3Active === true,
      isSelf: id === selfUid,
    }))
    .sort(compareTeammates)

const avatarAssetIds = ({ avatar }: MemberDoc): readonly string[] =>
  [avatar.assetId, avatar.actionAssetId, avatar.mountAssetId].filter((assetId): assetId is string =>
    Boolean(assetId),
  )

interface LibraryLoad {
  signature: string
  stop: Dispose
  done: boolean
}

class AvatarLibraries {
  readonly loaded = new Map<string, AssetLibraryDoc>()
  private readonly resolved = new Map<string, string>()
  private readonly loads = new Map<string, LibraryLoad>()

  constructor(
    private readonly data: DataPort,
    private readonly changed: () => void,
  ) {}

  follow(members: readonly StoredDoc<MemberDoc>[]): void {
    const wanted = new Map(
      members.flatMap(({ id, data }) => {
        const assetIds = avatarAssetIds(data)
        return assetIds.length > 0 ? [[id, assetIds] as const] : []
      }),
    )
    for (const [uid, load] of this.loads)
      if (wanted.get(uid)?.join('|') !== load.signature) this.finish(uid, load)
    for (const uid of [...this.loaded.keys(), ...this.resolved.keys()])
      if (!wanted.has(uid)) {
        this.loaded.delete(uid)
        this.resolved.delete(uid)
      }
    for (const [uid, assetIds] of wanted) this.load(uid, assetIds)
  }

  dispose(): void {
    for (const [uid, load] of this.loads) this.finish(uid, load)
  }

  private load(uid: string, assetIds: readonly string[]): void {
    const signature = assetIds.join('|')
    if (this.resolved.get(uid) === signature || this.loads.has(uid)) return
    const load: LibraryLoad = { signature, stop: () => {}, done: false }
    this.loads.set(uid, load)
    load.stop = this.data.watchDoc(
      { collection: 'assetLibraries', id: uid },
      (library) => {
        if (library) this.loaded.set(uid, library)
        else this.loaded.delete(uid)
        if (assetIds.every((assetId) => resolveAsset(library, assetId))) this.settle(uid, load)
        this.changed()
      },
      () => {
        this.loaded.delete(uid)
        this.settle(uid, load)
        this.changed()
      },
      'view',
    )
    if (load.done) load.stop()
  }

  private settle(uid: string, load: LibraryLoad): void {
    this.resolved.set(uid, load.signature)
    this.finish(uid, load)
  }

  private finish(uid: string, load: LibraryLoad): void {
    if (this.loads.get(uid) === load) this.loads.delete(uid)
    if (load.done) return
    load.done = true
    load.stop()
  }
}

class TeamDirectory implements Readable<readonly Teammate[]> {
  private readonly store: StoreApi<readonly Teammate[]>
  private readonly stopSession: Dispose
  private current: SessionPort | null = null
  private stopFeeds: Dispose = () => {}

  constructor(session: Readable<SessionPort | null>) {
    this.store = createStore<readonly Teammate[]>()(() => [])
    this.stopSession = session.subscribe((next) => this.follow(next))
    this.follow(session.get())
  }

  readonly get = (): readonly Teammate[] => this.store.getState()

  readonly subscribe = (listener: (team: readonly Teammate[]) => void): Dispose =>
    this.store.subscribe((team) => listener(team))

  dispose(): void {
    this.stopSession()
    this.follow(null)
  }

  private follow(session: SessionPort | null): void {
    if (session === this.current) {
      return
    }
    if (
      session &&
      session.data === this.current?.data &&
      session.presence === this.current.presence
    ) {
      this.current = session
      return
    }
    this.current = session
    this.stopFeeds()
    this.stopFeeds = () => {}
    this.store.setState([], true)
    if (!session) {
      return
    }
    let members: readonly StoredDoc<MemberDoc>[] = []
    const publish = () =>
      this.store.setState(
        buildTeam(members, session.presence.roster.get(), session.me.uid, libraries.loaded),
        true,
      )
    const libraries = new AvatarLibraries(session.data, publish)
    const stops = [
      session.data.watchQuery(
        { collection: 'members' },
        (docs) => {
          members = docs
          session.presence.setRosterMembers(
            members.map(({ id, data }) => ({ uid: id, updatedAt: data.updatedAt })),
          )
          libraries.follow(members)
          publish()
        },
        (error) => console.warn('Team directory failed', error),
      ),
      session.presence.roster.subscribe(publish),
    ]
    this.stopFeeds = () => {
      stops.forEach((stop) => stop())
      libraries.dispose()
      session.presence.setRosterMembers([])
    }
  }
}

export { TeamDirectory, buildTeam }

import { createStore, type StoreApi } from 'zustand/vanilla'
import type { StoredDoc } from '@/kernel/ports/data.port.ts'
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
      online: roster[id]?.online ?? false,
      location: roster[id]?.location ?? null,
      t3Active: roster[id]?.online === true && roster[id]?.t3Active === true,
      isSelf: id === selfUid,
    }))
    .sort(compareTeammates)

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
    const libraries = new Map<string, AssetLibraryDoc>()
    const libraryStops = new Map<string, Dispose>()
    const publish = () =>
      this.store.setState(
        buildTeam(members, session.presence.roster.get(), session.me.uid, libraries),
        true,
      )
    const stops = [
      session.data.watchQuery(
        { collection: 'members' },
        (docs) => {
          members = docs
          const wanted = new Set(
            members
              .filter(
                ({ data }) =>
                  data.avatar.assetId || data.avatar.actionAssetId || data.avatar.mountAssetId,
              )
              .map(({ id }) => id),
          )
          for (const [id, stop] of libraryStops)
            if (!wanted.has(id)) {
              stop()
              libraryStops.delete(id)
              libraries.delete(id)
            }
          for (const id of wanted)
            if (!libraryStops.has(id)) {
              libraryStops.set(
                id,
                session.data.watchDoc(
                  { collection: 'assetLibraries', id },
                  (library) => {
                    if (library) libraries.set(id, library)
                    else libraries.delete(id)
                    publish()
                  },
                  () => {
                    libraries.delete(id)
                    publish()
                  },
                ),
              )
            }
          publish()
        },
        (error) => console.warn('Team directory failed', error),
      ),
      session.presence.roster.subscribe(publish),
    ]
    this.stopFeeds = () => {
      stops.forEach((stop) => stop())
      libraryStops.forEach((stop) => stop())
    }
  }
}

export { TeamDirectory, buildTeam }

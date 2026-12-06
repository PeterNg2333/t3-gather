import { createStore, type StoreApi } from 'zustand/vanilla'
import type { StoredDoc } from '@/kernel/ports/data.port.ts'
import type { Roster } from '@/kernel/ports/presence.port.ts'
import type { SessionPort } from '@/kernel/ports/session.port.ts'
import type { Teammate } from '@/kernel/types.ts'
import type { MemberDoc } from '@/shared/data/member.dto.ts'
import type { Dispose, Readable, Uid } from '@/shared/types.ts'

const compareTeammates = (first: Teammate, second: Teammate): number =>
  Number(second.isSelf) - Number(first.isSelf) ||
  Number(second.online) - Number(first.online) ||
  first.displayName.localeCompare(second.displayName)

const buildTeam = (
  members: readonly StoredDoc<MemberDoc>[],
  roster: Roster,
  selfUid: Uid,
): Teammate[] =>
  members
    .map(({ id, data }) => ({
      uid: id,
      displayName: data.displayName,
      avatar: data.avatar,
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
    const publish = () =>
      this.store.setState(buildTeam(members, session.presence.roster.get(), session.me.uid), true)
    const stops = [
      session.data.watchQuery(
        { collection: 'members' },
        (docs) => {
          members = docs
          publish()
        },
        (error) => console.warn('Team directory failed', error),
      ),
      session.presence.roster.subscribe(publish),
    ]
    this.stopFeeds = () => stops.forEach((stop) => stop())
  }
}

export { TeamDirectory, buildTeam }

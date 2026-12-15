import { createStore, type StoreApi } from 'zustand/vanilla'
import type { Dispose, KernelContext, OfficeSnapshot, SessionPort, Uid } from '@/kernel/sdk.ts'
import { EMPTY_OFFICE_SNAPSHOT } from '@/shared/data/office.dto.ts'
import { OFFICE_HUB_CONFIG, type OfficeHubTab } from './constants.ts'
import { getMuted, playBellChime, setMuted as persistMuted } from './office-audio.helper.ts'
import { readStoredDistrict, writeStoredDistrict } from './office-hub.helper.ts'

interface FootVoteCounts {
  pollId: string
  countA: number
  countB: number
  votersA: readonly Uid[]
  votersB: readonly Uid[]
}

interface OfficeHubState {
  activeTab: OfficeHubTab
  kudosRecipient: Uid | null
  bellModalOpen: boolean
  footVote: FootVoteCounts | null
  muted: boolean
  lunchDistrict: string
  office: OfficeSnapshot
}

class OfficeHubService {
  private readonly ctx: KernelContext
  private readonly store: StoreApi<OfficeHubState>
  private readonly cleanups: Dispose[] = []
  private stopOfficeSnapshot: Dispose | null = null
  private lastBellId: string | null = null
  private readonly seenKudosIds = new Set<string>()
  private disposed = false

  constructor(ctx: KernelContext) {
    this.ctx = ctx
    this.store = createStore<OfficeHubState>()(() => ({
      activeTab: 'vote',
      kudosRecipient: null,
      bellModalOpen: false,
      footVote: null,
      muted: getMuted(),
      lunchDistrict: readStoredDistrict(),
      office: EMPTY_OFFICE_SNAPSHOT,
    }))

    this.cleanups.push(
      ctx.events.on('office:foot-vote-update', (payload) => {
        this.store.setState({
          footVote: {
            pollId: payload.pollId,
            countA: payload.countA,
            countB: payload.countB,
            votersA: payload.votersA,
            votersB: payload.votersB,
          },
        })
      }),
    )

    this.cleanups.push(
      ctx.events.on('office:open-hub', ({ tab }) => {
        if (tab) {
          this.setTab(tab)
          if (this.ctx.host.getState().sidebar !== OFFICE_HUB_CONFIG.pluginId) {
            this.ctx.host.toggleSidebar(OFFICE_HUB_CONFIG.pluginId)
          }
          return
        }
        this.ctx.host.toggleSidebar(OFFICE_HUB_CONFIG.pluginId)
      }),
    )

    this.cleanups.push(
      ctx.events.on('office:open-kudos', ({ toUid }) => {
        if (toUid) {
          this.setKudosRecipient(toUid)
        }
        if (this.ctx.host.getState().sidebar !== OFFICE_HUB_CONFIG.kudosSidebarId) {
          this.ctx.host.toggleSidebar(OFFICE_HUB_CONFIG.kudosSidebarId)
        }
      }),
    )

    this.cleanups.push(
      ctx.events.on('office:open-bell', () => {
        this.setBellModalOpen(true)
      }),
    )

    this.cleanups.push(
      ctx.session.subscribe((session) => {
        this.bindSession(session)
      }),
    )

    this.bindSession(ctx.session.get())
  }

  readonly get = (): OfficeHubState => this.store.getState()

  readonly subscribe = (listener: (state: OfficeHubState) => void): Dispose =>
    this.store.subscribe(listener)

  now(): number {
    return this.ctx.session.get()?.presence.now() ?? Date.now()
  }

  enterTomatoKingdom(): boolean {
    const game = this.ctx.host.getState().games['tomato-kingdom']
    if (!game) return false
    if (this.ctx.host.getState().sidebar === OFFICE_HUB_CONFIG.pluginId) {
      this.ctx.host.toggleSidebar(OFFICE_HUB_CONFIG.pluginId)
    }
    this.ctx.host.launchGame(game.id, game.defaultRoomId)
    return true
  }

  setTab(tab: OfficeHubTab): void {
    this.store.setState({ activeTab: tab })
  }

  setKudosRecipient(uid: Uid | null): void {
    this.store.setState({ kudosRecipient: uid })
  }

  setBellModalOpen(open: boolean): void {
    this.store.setState({ bellModalOpen: open })
  }

  setMuted(muted: boolean): void {
    persistMuted(muted)
    this.store.setState({ muted })
  }

  setLunchDistrict(district: string): void {
    writeStoredDistrict(district)
    this.store.setState({ lunchDistrict: district })
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.unbindOffice()
    for (const cleanup of this.cleanups) {
      cleanup()
    }
    this.cleanups.length = 0
  }

  private unbindOffice(): void {
    if (this.stopOfficeSnapshot) {
      this.stopOfficeSnapshot()
      this.stopOfficeSnapshot = null
    }
  }

  private bindSession(session: SessionPort | null): void {
    this.unbindOffice()
    this.lastBellId = null
    this.seenKudosIds.clear()

    const officePort = session?.office
    if (!officePort) {
      this.store.setState({ office: EMPTY_OFFICE_SNAPSHOT })
      return
    }

    const initial = officePort.snapshot.get()
    this.seedInitialSnapshot(initial)
    this.store.setState({ office: initial })

    this.stopOfficeSnapshot = officePort.snapshot.subscribe((next) => {
      if (this.disposed) return
      this.handleSnapshotUpdate(next)
    })
  }

  private seedInitialSnapshot(snapshot: OfficeSnapshot): void {
    const now = this.now()
    if (snapshot.bell) {
      this.lastBellId = snapshot.bell.id
      if (now - snapshot.bell.rungAt <= OFFICE_HUB_CONFIG.freshBellMaxAgeMs) {
        this.emitBellRung(snapshot.bell)
      }
    }
    for (const entry of snapshot.kudos) {
      this.seenKudosIds.add(entry.id)
    }
  }

  private handleSnapshotUpdate(snapshot: OfficeSnapshot): void {
    this.store.setState({ office: snapshot })
    const now = this.now()

    const bell = snapshot.bell
    if (bell && bell.id !== this.lastBellId) {
      this.lastBellId = bell.id
      if (now - bell.rungAt <= OFFICE_HUB_CONFIG.freshBellMaxAgeMs) {
        this.emitBellRung(bell)
      }
    }

    for (const entry of snapshot.kudos) {
      if (this.seenKudosIds.has(entry.id)) continue
      this.seenKudosIds.add(entry.id)
      if (now - entry.createdAt <= OFFICE_HUB_CONFIG.freshKudosMaxAgeMs) {
        this.ctx.events.emit('office:kudos-received', {
          id: entry.id,
          fromUid: entry.fromUid,
          toUid: entry.toUid,
          badge: entry.badge,
          message: entry.message,
        })
      }
    }
  }

  private emitBellRung(bell: NonNullable<OfficeSnapshot['bell']>): void {
    this.ctx.events.emit('office:bell-rung', {
      id: bell.id,
      ringerUid: bell.ringerUid,
      message: bell.message,
      rungAt: bell.rungAt,
    })
    if (!this.store.getState().muted) {
      playBellChime()
    }
  }
}

export { OfficeHubService }
export type { FootVoteCounts, OfficeHubState }

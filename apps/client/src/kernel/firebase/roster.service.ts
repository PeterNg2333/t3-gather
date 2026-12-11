import { buildCompactRoster, coarseLocation } from '@/kernel/firebase/presence.helper.ts'
import type { Roster, RosterEntry, RosterMember } from '@/kernel/ports/presence.port.ts'
import type { Dispose, Uid } from '@/shared/types.ts'

interface LegacyRosterSource {
  watch(uid: Uid, receive: (entry: RosterEntry | null) => void): Dispose
}

interface LegacyWatch {
  stop: Dispose
}

class RosterDirectory {
  private compact: Roster = {}
  private ready = false
  private disposed = false
  private members = new Set<Uid>()
  private readonly legacy = new Map<Uid, RosterEntry>()
  private readonly watches = new Map<Uid, LegacyWatch>()

  constructor(
    private readonly source: LegacyRosterSource,
    private readonly publish: (roster: Roster) => void,
  ) {}

  receiveCompact(raw: unknown): void {
    if (this.disposed) return
    this.compact = buildCompactRoster(raw)
    this.ready = true
    this.syncWatches()
    this.emit()
  }

  follow(members: readonly RosterMember[]): void {
    if (this.disposed) return
    this.members = new Set(members.map(({ uid }) => uid))
    this.syncWatches()
    this.emit()
  }

  dispose(): void {
    this.disposed = true
    const watches = [...this.watches.values()]
    this.watches.clear()
    for (const watch of watches) watch.stop()
    this.legacy.clear()
  }

  private syncWatches(): void {
    if (!this.ready || this.disposed) return
    for (const uid of this.watches.keys())
      if (!this.members.has(uid) || this.compact[uid]?.online) this.release(uid)
    for (const uid of this.members) {
      if (this.disposed) return
      if (!this.members.has(uid) || this.compact[uid]?.online || this.watches.has(uid)) continue
      const watch: LegacyWatch = { stop: () => {} }
      this.watches.set(uid, watch)
      const stop = this.source.watch(uid, (entry) => {
        if (this.watches.get(uid) === watch) this.receiveLegacy(uid, entry)
      })
      if (this.watches.get(uid) === watch) watch.stop = stop
      else stop()
    }
  }

  private receiveLegacy(uid: Uid, entry: RosterEntry | null): void {
    if (this.disposed || this.compact[uid]?.online || !this.members.has(uid)) return
    if (entry) {
      this.legacy.set(uid, {
        ...entry,
        location: entry.location ? coarseLocation(entry.location) : null,
      })
    } else {
      const previous = this.legacy.get(uid)
      if (previous)
        this.legacy.set(uid, {
          ...previous,
          online: false,
          sessionCount: 0,
          location: null,
          t3Active: false,
        })
    }
    this.emit()
  }

  private release(uid: Uid): void {
    const watch = this.watches.get(uid)
    this.watches.delete(uid)
    watch?.stop()
    this.legacy.delete(uid)
  }

  private emit(): void {
    if (this.disposed) return
    const roster: Record<Uid, RosterEntry> = { ...this.compact }
    for (const [uid, legacy] of this.legacy) {
      const compact = roster[uid]
      if (compact?.online) continue
      roster[uid] =
        !compact || legacy.online
          ? legacy
          : { ...compact, lastSeen: Math.max(compact.lastSeen ?? 0, legacy.lastSeen ?? 0) || null }
    }
    this.publish(roster)
  }
}

export { RosterDirectory }
export type { LegacyRosterSource }

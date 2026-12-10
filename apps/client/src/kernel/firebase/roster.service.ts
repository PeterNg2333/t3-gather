import { buildCompactRoster, coarseLocation } from '@/kernel/firebase/presence.helper.ts'
import type { Roster, RosterEntry, RosterMember } from '@/kernel/ports/presence.port.ts'
import type { Dispose, Uid } from '@/shared/types.ts'

interface LegacyRosterSource {
  read(uid: Uid): Promise<RosterEntry | null>
  watch(uid: Uid, receive: (entry: RosterEntry | null) => void): Dispose
}

class RosterDirectory {
  private compact: Roster = {}
  private ready = false
  private disposed = false
  private members = new Map<Uid, number>()
  private readonly probed = new Map<Uid, number>()
  private readonly pending = new Map<Uid, object>()
  private readonly legacy = new Map<Uid, RosterEntry>()
  private readonly stops = new Map<Uid, Dispose>()

  constructor(
    private readonly source: LegacyRosterSource,
    private readonly publish: (roster: Roster) => void,
  ) {}

  receiveCompact(raw: unknown): void {
    if (this.disposed) return
    this.compact = buildCompactRoster(raw)
    this.ready = true
    for (const [uid, entry] of Object.entries(this.compact)) {
      if (!entry.online) continue
      this.release(uid)
      const revision = this.members.get(uid)
      if (revision !== undefined) this.probed.set(uid, revision)
    }
    this.emit()
    this.discover()
  }

  follow(members: readonly RosterMember[]): void {
    if (this.disposed) return
    this.members = new Map(members.map(({ uid, updatedAt }) => [uid, updatedAt]))
    for (const [uid, revision] of this.members)
      if (this.compact[uid]?.online) this.probed.set(uid, revision)
    for (const uid of new Set([...this.probed.keys(), ...this.legacy.keys()])) {
      if (!this.members.has(uid)) {
        this.release(uid)
        this.probed.delete(uid)
      }
    }
    this.emit()
    this.discover()
  }

  dispose(): void {
    this.disposed = true
    for (const stop of this.stops.values()) stop()
    this.stops.clear()
    this.pending.clear()
    this.legacy.clear()
  }

  private discover(): void {
    if (!this.ready || this.disposed) return
    for (const [uid, revision] of this.members) {
      if (this.compact[uid]?.online || this.stops.has(uid) || this.probed.get(uid) === revision)
        continue
      this.probed.set(uid, revision)
      const request = {}
      this.pending.set(uid, request)
      void this.source.read(uid).then(
        (entry) => {
          if (
            this.disposed ||
            this.pending.get(uid) !== request ||
            !this.members.has(uid) ||
            this.compact[uid]?.online
          )
            return
          this.pending.delete(uid)
          this.receiveLegacy(uid, entry)
          if (!entry?.online) return
          this.stops.set(
            uid,
            this.source.watch(uid, (next) => this.receiveLegacy(uid, next)),
          )
        },
        (error: unknown) => {
          if (this.pending.get(uid) === request) this.pending.delete(uid)
          if (!this.disposed) console.warn('Legacy presence probe failed', error)
        },
      )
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
    this.pending.delete(uid)
    this.stops.get(uid)?.()
    this.stops.delete(uid)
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

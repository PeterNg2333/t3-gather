import {
  onDisconnect,
  ref,
  serverTimestamp,
  update,
  type Database,
  type DatabaseReference,
} from 'firebase/database'
import { RTDB_PATHS } from './constants.ts'
import { coarseLocation } from './presence.helper.ts'
import type { PresenceLocation } from '@/shared/data/presence.dto.ts'

class PresenceSessionWriter {
  private readonly sessionRef: DatabaseReference
  private readonly lastSeenRef: DatabaseReference
  private readonly rosterSessionRef: DatabaseReference
  private readonly rosterLastSeenRef: DatabaseReference
  private location: PresenceLocation = { area: 'lobby' }
  private active = false
  private t3Active = false
  private registered = false
  private registration = 0
  private lastCompact: string | null = null
  private writes: Promise<void> = Promise.resolve()

  constructor(
    private readonly database: Database,
    private readonly uid: string,
    private readonly tabId: string,
  ) {
    this.sessionRef = ref(database, `${RTDB_PATHS.status}/${uid}/sessions/${tabId}`)
    this.lastSeenRef = ref(database, `${RTDB_PATHS.status}/${uid}/lastSeen`)
    this.rosterSessionRef = ref(database, `${RTDB_PATHS.roster}/${uid}/sessions/${tabId}`)
    this.rosterLastSeenRef = ref(database, `${RTDB_PATHS.roster}/${uid}/lastSeen`)
  }

  start(location: PresenceLocation): void {
    this.active = true
    this.location = location
  }

  disconnected(): void {
    this.registered = false
    this.registration += 1
  }

  async connect(armOthers: () => Promise<unknown>): Promise<void> {
    const registration = ++this.registration
    this.registered = false
    await Promise.all([
      onDisconnect(this.sessionRef).remove(),
      onDisconnect(this.lastSeenRef).set(serverTimestamp()),
      onDisconnect(this.rosterSessionRef).remove(),
      onDisconnect(this.rosterLastSeenRef).set(serverTimestamp()),
      armOthers(),
    ])
    if (!this.active || registration !== this.registration) return
    this.registered = true
    this.lastCompact = null
    await this.write()
  }

  async stop(): Promise<void> {
    this.active = false
    this.disconnected()
    await update(ref(this.database), {
      [`${RTDB_PATHS.status}/${this.uid}/sessions/${this.tabId}`]: null,
      [`${RTDB_PATHS.status}/${this.uid}/lastSeen`]: serverTimestamp(),
      [`${RTDB_PATHS.roster}/${this.uid}/sessions/${this.tabId}`]: null,
      [`${RTDB_PATHS.roster}/${this.uid}/lastSeen`]: serverTimestamp(),
    })
    await Promise.all([
      onDisconnect(this.sessionRef).cancel(),
      onDisconnect(this.lastSeenRef).cancel(),
      onDisconnect(this.rosterSessionRef).cancel(),
      onDisconnect(this.rosterLastSeenRef).cancel(),
    ])
  }

  setLocation(location: PresenceLocation): Promise<void> {
    this.location = location
    return this.write()
  }

  setT3Activity(active: boolean): Promise<void> {
    this.t3Active = active
    return this.write()
  }

  private write(): Promise<void> {
    const registration = this.registration
    const write = this.writes.then(async () => {
      if (!this.active || !this.registered || registration !== this.registration) return
      const compact = { location: coarseLocation(this.location), t3Active: this.t3Active }
      const signature = JSON.stringify(compact)
      const values: Record<string, unknown> = {
        [`${RTDB_PATHS.status}/${this.uid}/sessions/${this.tabId}`]: {
          location: this.location,
          lastSeen: serverTimestamp(),
          t3Active: this.t3Active,
        },
      }
      if (this.lastCompact !== signature)
        values[`${RTDB_PATHS.roster}/${this.uid}/sessions/${this.tabId}`] = {
          ...compact,
          lastSeen: serverTimestamp(),
        }
      await update(ref(this.database), values)
      if (registration === this.registration) this.lastCompact = signature
    })
    this.writes = write.catch(() => {})
    return write
  }
}

export { PresenceSessionWriter }

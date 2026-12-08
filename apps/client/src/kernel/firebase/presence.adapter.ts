import {
  onChildAdded,
  onChildChanged,
  onChildRemoved,
  onDisconnect,
  onValue,
  ref,
  remove,
  serverTimestamp,
  set,
  type Database,
  type DatabaseReference,
  type DataSnapshot,
} from 'firebase/database'
import { createStore, type StoreApi } from 'zustand/vanilla'
import { PRESENCE_SYNC, RTDB_PATHS } from '@/kernel/firebase/constants.ts'
import { EffectChannel } from '@/kernel/firebase/effect-channel.service.ts'
import { ShotChannel } from '@/kernel/firebase/shot-channel.service.ts'
import { GatedFeed, PositionPublisher } from '@/kernel/firebase/position.service.ts'
import { buildRoster } from '@/kernel/firebase/presence.helper.ts'
import type { TabActivity } from '@/kernel/firebase/types.ts'
import type {
  EffectCast,
  PresencePort,
  ProjectileThrow,
  ReceiveEffect,
  ReceivePosition,
  ReceiveProjectile,
  ReceiveQuota,
  ReceiveSkillCast,
  Roster,
  SkillCastInput,
} from '@/kernel/ports/presence.port.ts'
import { PositionSampleSchema, type PresenceLocation } from '@/shared/data/presence.dto.ts'
import type { EffectQuota } from '@/shared/lobby/fx/fx-quota.helper.ts'
import type { Dispose, PositionSample, Readable, Uid } from '@/shared/types.ts'

interface PresenceOptions {
  uid: Uid
  tab: TabActivity
  tabId?: string
}

const LOBBY: PresenceLocation = { area: 'lobby' }

class PresenceAdapter implements PresencePort {
  readonly roster: Readable<Roster>
  readonly tabId: string
  private readonly database: Database
  private readonly uid: Uid
  private readonly tab: TabActivity
  private readonly rosterStore: StoreApi<Roster>
  private readonly publisher: PositionPublisher
  private readonly feed: GatedFeed<Parameters<ReceivePosition>>
  private readonly shots: ShotChannel
  private readonly effects: EffectChannel
  private readonly sessionRef: DatabaseReference
  private readonly lastSeenRef: DatabaseReference
  private readonly cleanups: Dispose[] = []
  private location: PresenceLocation = LOBBY
  private offsetMs = 0
  private started = false
  private inGame = false
  private t3Active = false

  constructor(database: Database, options: PresenceOptions) {
    this.database = database
    this.uid = options.uid
    this.tab = options.tab
    this.tabId = options.tabId ?? crypto.randomUUID()
    const statusPath = `${RTDB_PATHS.status}/${options.uid}`
    this.sessionRef = ref(database, `${statusPath}/sessions/${this.tabId}`)
    this.lastSeenRef = ref(database, `${statusPath}/lastSeen`)
    this.rosterStore = createStore<Roster>()(() => ({}))
    this.roster = {
      get: () => this.rosterStore.getState(),
      subscribe: (listener) => this.rosterStore.subscribe((roster) => listener(roster)),
    }
    this.publisher = new PositionPublisher(
      (sample) => this.writePosition(sample),
      () => this.now(),
    )
    this.feed = new GatedFeed((receive) => this.attachPositions(receive))
    this.shots = new ShotChannel(database, options.uid, () => this.now())
    this.effects = new EffectChannel(database, options.uid, () => this.now())
  }

  start(location: PresenceLocation = LOBBY): void {
    if (this.started) {
      return
    }
    this.started = true
    this.location = location
    this.cleanups.push(
      onValue(ref(this.database, RTDB_PATHS.connected), (snapshot) => {
        if (snapshot.val() === true) {
          void this.registerSession()
        }
      }),
      onValue(ref(this.database, RTDB_PATHS.serverTimeOffset), (snapshot) => {
        this.offsetMs = Number(snapshot.val()) || 0
      }),
      onValue(ref(this.database, RTDB_PATHS.status), (snapshot) =>
        this.rosterStore.setState(buildRoster(snapshot.val()), true),
      ),
      this.tab.onChange(() => this.syncGates()),
    )
    this.syncGates()
  }

  async stop(): Promise<void> {
    if (!this.started) {
      return
    }
    this.started = false
    this.cleanups.splice(0).forEach((cleanup) => cleanup())
    this.syncGates()
    const leave = Promise.all([
      onDisconnect(this.sessionRef).cancel(),
      onDisconnect(this.lastSeenRef).cancel(),
      this.shots.leave(),
      this.effects.leave(),
      remove(this.sessionRef),
      set(this.lastSeenRef, serverTimestamp()),
    ])
    await Promise.race([
      leave.catch((error) => console.warn('Presence cleanup failed', error)),
      new Promise((resolve) => setTimeout(resolve, PRESENCE_SYNC.stopTimeoutMs)),
    ])
  }

  now(): number {
    return Date.now() + this.offsetMs
  }

  async setLocation(location: PresenceLocation): Promise<void> {
    this.location = location
    if (this.started) {
      await this.writeSession()
    }
  }

  async setT3Activity(active: boolean): Promise<void> {
    this.t3Active = active
    if (this.started) {
      await this.writeSession()
    }
  }

  publishPosition(sample: PositionSample): void {
    this.publisher.publish(sample)
  }

  watchPositions(receive: ReceivePosition): Dispose {
    return this.feed.watch(receive)
  }

  throwProjectile(shot: ProjectileThrow): boolean {
    return this.isOpen() && this.shots.throwProjectile(shot)
  }

  castSkill(cast: SkillCastInput): boolean {
    return this.isOpen() && this.shots.castSkill(cast)
  }

  watchSkillCasts(receive: ReceiveSkillCast): Dispose {
    return this.shots.watchSkillCasts(receive)
  }

  watchProjectiles(receive: ReceiveProjectile): Dispose {
    return this.shots.watchProjectiles(receive)
  }

  async publishEffect(cast: EffectCast, quota: EffectQuota | null): Promise<boolean> {
    if (!this.isOpen()) {
      return false
    }
    await this.effects.publish(cast, quota)
    return true
  }

  watchEffects(receive: ReceiveEffect): Dispose {
    return this.effects.watch(receive)
  }

  readEffect(uid: Uid, t: number): Promise<unknown> {
    return this.effects.read(uid, t)
  }

  watchEffectQuota(receive: ReceiveQuota): Dispose {
    return this.effects.watchQuota(receive)
  }

  setInGame(inGame: boolean): void {
    this.inGame = inGame
    this.syncGates()
  }

  private isOpen(): boolean {
    return this.started && !this.inGame && this.tab.isActive()
  }

  private syncGates(): void {
    const open = this.isOpen()
    this.publisher.setEnabled(open)
    this.feed.setOpen(open)
    this.shots.setOpen(open)
    this.effects.setOpen(open)
  }

  private async registerSession(): Promise<void> {
    try {
      await onDisconnect(this.sessionRef).remove()
      await onDisconnect(this.lastSeenRef).set(serverTimestamp())
      await this.shots.registerDisconnect()
      await this.effects.registerDisconnect()
      await this.writeSession()
    } catch (error) {
      console.warn('Presence session registration failed', error)
    }
  }

  private writeSession(): Promise<void> {
    return set(this.sessionRef, {
      location: this.location,
      lastSeen: serverTimestamp(),
      t3Active: this.t3Active,
    })
  }

  private attachPositions(receive: ReceivePosition): Dispose {
    const positions = ref(this.database, RTDB_PATHS.pos)
    const forward = (snapshot: DataSnapshot, removed: boolean) => {
      if (snapshot.key === null || snapshot.key === this.uid) {
        return
      }
      const parsed = removed ? null : PositionSampleSchema.safeParse(snapshot.val())
      receive(snapshot.key, parsed?.success ? parsed.data : null)
    }
    const stops = [
      onChildAdded(positions, (snapshot) => forward(snapshot, false)),
      onChildChanged(positions, (snapshot) => forward(snapshot, false)),
      onChildRemoved(positions, (snapshot) => forward(snapshot, true)),
    ]
    return () => stops.forEach((stop) => stop())
  }

  private writePosition(sample: PositionSample): void {
    set(ref(this.database, `${RTDB_PATHS.pos}/${this.uid}`), sample).catch((error) =>
      console.warn('Position write failed', error),
    )
  }
}

export { PresenceAdapter }
export type { PresenceOptions }

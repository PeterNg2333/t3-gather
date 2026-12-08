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
  update,
  type Database,
  type DatabaseReference,
  type DataSnapshot,
} from 'firebase/database'
import { createStore, type StoreApi } from 'zustand/vanilla'
import { PRESENCE_SYNC, RTDB_PATHS } from '@/kernel/firebase/constants.ts'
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
import { PROJECTILE_RULES } from '@/shared/constants.ts'
import {
  EffectBroadcastSchema,
  EffectQuotaSchema,
  PositionSampleSchema,
  ProjectileShotSchema,
  SkillCastSchema,
  type PresenceLocation,
  type ProjectileShot,
  type SkillCast,
} from '@/shared/data/presence.dto.ts'
import { dayIndex, type EffectQuota } from '@/shared/lobby/fx-quota.helper.ts'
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
  private readonly projectileFeed: GatedFeed<Parameters<ReceiveProjectile>>
  private readonly skillFeed: GatedFeed<Parameters<ReceiveSkillCast>>
  private readonly effectFeed: GatedFeed<Parameters<ReceiveEffect>>
  private readonly fxRef: DatabaseReference
  private readonly effectRef: DatabaseReference
  private readonly quotaRef: DatabaseReference
  private readonly sessionRef: DatabaseReference
  private readonly lastSeenRef: DatabaseReference
  private readonly cleanups: Dispose[] = []
  private location: PresenceLocation = LOBBY
  private offsetMs = 0
  private started = false
  private inGame = false
  private t3Active = false
  private shotSequence = 0
  private lastShotAt = Number.NEGATIVE_INFINITY
  private lastSkillAt = Number.NEGATIVE_INFINITY

  constructor(database: Database, options: PresenceOptions) {
    this.database = database
    this.uid = options.uid
    this.tab = options.tab
    this.tabId = options.tabId ?? crypto.randomUUID()
    const statusPath = `${RTDB_PATHS.status}/${options.uid}`
    this.sessionRef = ref(database, `${statusPath}/sessions/${this.tabId}`)
    this.lastSeenRef = ref(database, `${statusPath}/lastSeen`)
    this.fxRef = ref(database, `${RTDB_PATHS.fx}/${options.uid}`)
    this.effectRef = ref(database, `${RTDB_PATHS.aifx}/${options.uid}`)
    this.quotaRef = ref(database, `${RTDB_PATHS.aifxQuota}/${options.uid}`)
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
    this.projectileFeed = new GatedFeed((receive) => this.attachProjectiles(receive))
    this.skillFeed = new GatedFeed((receive) => this.attachSkillCasts(receive))
    this.effectFeed = new GatedFeed((receive) => this.attachEffects(receive))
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
      onDisconnect(this.fxRef).cancel(),
      onDisconnect(this.effectRef).cancel(),
      remove(this.sessionRef),
      remove(this.fxRef),
      remove(this.effectRef),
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
    const now = this.now()
    const open = this.started && !this.inGame && this.tab.isActive()
    if (!open || now - this.lastShotAt < PROJECTILE_RULES.cooldownMs) {
      return false
    }
    this.lastShotAt = now
    const precision = PRESENCE_SYNC.projectilePrecision
    const next: ProjectileShot = {
      k: shot.k,
      x: Math.round(shot.x * precision) / precision,
      y: Math.round(shot.y * precision) / precision,
      a: ((Math.round(shot.a) % 360) + 360) % 360,
      t: Math.round(now),
      n: ++this.shotSequence,
    }
    set(this.fxRef, next).catch((error) => console.warn('Projectile write failed', error))
    return true
  }

  castSkill(cast: SkillCastInput): boolean {
    const now = this.now()
    const open = this.started && !this.inGame && this.tab.isActive()
    if (!open || now - this.lastSkillAt < cast.cooldownMs) {
      return false
    }
    this.lastSkillAt = now
    const precision = PRESENCE_SYNC.projectilePrecision
    const next: SkillCast = {
      k: 'skill',
      x: Math.round(cast.x * precision) / precision,
      y: Math.round(cast.y * precision) / precision,
      a: ((Math.round(cast.a) % 360) + 360) % 360,
      t: Math.round(now),
      n: ++this.shotSequence,
      s: cast.s,
    }
    set(this.fxRef, next).catch((error) => console.warn('Skill cast write failed', error))
    return true
  }

  watchSkillCasts(receive: ReceiveSkillCast): Dispose {
    return this.skillFeed.watch(receive)
  }

  watchProjectiles(receive: ReceiveProjectile): Dispose {
    return this.projectileFeed.watch(receive)
  }

  async publishEffect(cast: EffectCast, quota: EffectQuota | null): Promise<boolean> {
    if (!this.started || this.inGame || !this.tab.isActive()) {
      return false
    }
    const precision = PRESENCE_SYNC.projectilePrecision
    const now = this.now()
    const day = dayIndex(now)
    const stamp = serverTimestamp()
    await update(ref(this.database), {
      [`${RTDB_PATHS.aifx}/${this.uid}`]: {
        t: stamp,
        x: Math.round(cast.x * precision) / precision,
        y: Math.round(cast.y * precision) / precision,
        spec: cast.spec,
      },
      [`${RTDB_PATHS.aifxQuota}/${this.uid}`]: {
        t: stamp,
        d: day,
        c: quota !== null && quota.d === day ? quota.c + 1 : 1,
      },
    })
    return true
  }

  watchEffects(receive: ReceiveEffect): Dispose {
    return this.effectFeed.watch(receive)
  }

  watchEffectQuota(receive: ReceiveQuota): Dispose {
    return onValue(this.quotaRef, (snapshot) => {
      const parsed = EffectQuotaSchema.safeParse(snapshot.val())
      receive(parsed.success ? parsed.data : null)
    })
  }

  setInGame(inGame: boolean): void {
    this.inGame = inGame
    this.syncGates()
  }

  private syncGates(): void {
    const open = this.started && !this.inGame && this.tab.isActive()
    this.publisher.setEnabled(open)
    this.feed.setOpen(open)
    this.projectileFeed.setOpen(open)
    this.skillFeed.setOpen(open)
    this.effectFeed.setOpen(open)
  }

  private async registerSession(): Promise<void> {
    try {
      await onDisconnect(this.sessionRef).remove()
      await onDisconnect(this.lastSeenRef).set(serverTimestamp())
      await onDisconnect(this.fxRef).remove()
      await onDisconnect(this.effectRef).remove()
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

  private attachProjectiles(receive: ReceiveProjectile): Dispose {
    const shots = ref(this.database, RTDB_PATHS.fx)
    const forward = (snapshot: DataSnapshot) => {
      const parsed = ProjectileShotSchema.safeParse(snapshot.val())
      const fresh = parsed.success && this.now() - parsed.data.t < PRESENCE_SYNC.projectileStaleMs
      if (snapshot.key !== null && snapshot.key !== this.uid && fresh) {
        receive(snapshot.key, parsed.data)
      }
    }
    const stops = [onChildAdded(shots, forward), onChildChanged(shots, forward)]
    return () => stops.forEach((stop) => stop())
  }

  private attachSkillCasts(receive: ReceiveSkillCast): Dispose {
    const shots = ref(this.database, RTDB_PATHS.fx)
    const forward = (snapshot: DataSnapshot) => {
      const parsed = SkillCastSchema.safeParse(snapshot.val())
      const fresh = parsed.success && this.now() - parsed.data.t < PRESENCE_SYNC.projectileStaleMs
      if (snapshot.key !== null && snapshot.key !== this.uid && fresh) {
        receive(snapshot.key, parsed.data)
      }
    }
    const stops = [onChildAdded(shots, forward), onChildChanged(shots, forward)]
    return () => stops.forEach((stop) => stop())
  }

  private attachEffects(receive: ReceiveEffect): Dispose {
    const effects = ref(this.database, RTDB_PATHS.aifx)
    const forward = (snapshot: DataSnapshot) => {
      const parsed = EffectBroadcastSchema.safeParse(snapshot.val())
      const fresh = parsed.success && this.now() - parsed.data.t < PRESENCE_SYNC.effectStaleMs
      if (snapshot.key !== null && snapshot.key !== this.uid && fresh) {
        receive(snapshot.key, parsed.data)
      }
    }
    const stops = [onChildAdded(effects, forward), onChildChanged(effects, forward)]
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

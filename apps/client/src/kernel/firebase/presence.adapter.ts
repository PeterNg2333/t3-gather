import {
  get,
  onChildAdded,
  onChildChanged,
  onChildRemoved,
  onValue,
  ref,
  runTransaction,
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
import { SkillChannel } from '@/kernel/firebase/skill-channel.service.ts'
import { LobbyFeed, PositionPublisher } from '@/kernel/firebase/position.service.ts'
import { buildRoster, liveInteractions } from '@/kernel/firebase/presence.helper.ts'
import { PresenceSessionWriter } from './presence-session.service.ts'
import { RosterDirectory } from '@/kernel/firebase/roster.service.ts'
import type { TabActivity } from '@/kernel/firebase/types.ts'
import { SharedFeedRegistry } from '@/kernel/host/feed.registry.ts'
import type { FeedKey } from '@/kernel/ports/feed.port.ts'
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
  RosterEntry,
  RosterMember,
  SkillCastInput,
} from '@/kernel/ports/presence.port.ts'
import { PositionSampleSchema, type PresenceLocation } from '@/shared/data/presence.dto.ts'
import type { EffectQuota } from '@/shared/lobby/fx/fx-quota.helper.ts'
import type { Dispose, PositionSample, Readable, Uid } from '@/shared/types.ts'
import {
  InteractionSessionSchema,
  type InteractionSession,
  type ObjectPresetBinding,
} from '@/shared/lobby/object-interaction.dto.ts'

interface PresenceOptions {
  uid: Uid
  tab: TabActivity
  tabId?: string
  feeds?: SharedFeedRegistry
}

type InteractionSessions = Readonly<Record<string, InteractionSession>>

const LOBBY: PresenceLocation = { area: 'lobby' }

class PresenceAdapter implements PresencePort {
  readonly roster: Readable<Roster>
  readonly tabId: string
  private readonly database: Database
  private readonly uid: Uid
  private readonly tab: TabActivity
  private readonly rosterStore: StoreApi<Roster>
  private readonly publisher: PositionPublisher
  private readonly feeds: SharedFeedRegistry
  private readonly feed: LobbyFeed<Parameters<ReceivePosition>>
  private readonly shots: ShotChannel
  private readonly skills: SkillChannel
  private readonly effects: EffectChannel
  private readonly session: PresenceSessionWriter
  private readonly cleanups: Dispose[] = []
  private offsetMs = 0
  private started = false
  private inGame = false
  private directory: RosterDirectory | null = null
  private members: readonly RosterMember[] = []

  constructor(database: Database, options: PresenceOptions) {
    this.database = database
    this.uid = options.uid
    this.tab = options.tab
    this.tabId = options.tabId ?? crypto.randomUUID()
    this.session = new PresenceSessionWriter(database, options.uid, this.tabId)
    this.rosterStore = createStore<Roster>()(() => ({}))
    this.roster = {
      get: () => this.rosterStore.getState(),
      subscribe: (listener) => this.rosterStore.subscribe((roster) => listener(roster)),
    }
    this.publisher = new PositionPublisher(
      (sample) => this.writePosition(sample),
      () => this.now(),
    )
    this.feeds = options.feeds ?? new SharedFeedRegistry({ visibility: options.tab })
    this.feed = new LobbyFeed(this.feeds, 'detect', RTDB_PATHS.pos, (receive) =>
      this.attachPositions(receive),
    )
    const now = () => this.now()
    this.shots = new ShotChannel(database, options.uid, now, this.feeds)
    this.skills = new SkillChannel(database, options.uid, now, this.feeds)
    this.effects = new EffectChannel(database, options.uid, now, this.feeds)
  }

  start(location: PresenceLocation = LOBBY): void {
    if (this.started) {
      return
    }
    this.started = true
    this.session.start(location)
    this.directory = new RosterDirectory(
      {
        read: async (uid) => {
          const snapshot = await get(ref(this.database, `${RTDB_PATHS.status}/${uid}`))
          return buildRoster({ [uid]: snapshot.val() })[uid] ?? null
        },
        watch: (uid, receive) => this.followStatus(uid, 'focus', receive),
      },
      (roster) => this.rosterStore.setState(roster, true),
    )
    this.directory.follow(this.members)
    this.cleanups.push(
      onValue(ref(this.database, RTDB_PATHS.connected), (snapshot) => {
        if (snapshot.val() === true) {
          void this.registerSession()
        } else {
          this.session.disconnected()
        }
      }),
      onValue(ref(this.database, RTDB_PATHS.serverTimeOffset), (snapshot) => {
        this.offsetMs = Number(snapshot.val()) || 0
      }),
      onValue(ref(this.database, RTDB_PATHS.roster), (snapshot) =>
        this.directory?.receiveCompact(snapshot.val()),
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
    this.directory?.dispose()
    this.directory = null
    this.syncGates()
    const leave = Promise.all([
      this.session.stop(),
      this.shots.leave(),
      this.skills.leave(),
      this.effects.leave(),
    ])
    await Promise.race([
      leave.catch((error) => console.warn('Presence cleanup failed', error)),
      new Promise((resolve) => setTimeout(resolve, PRESENCE_SYNC.stopTimeoutMs)),
    ])
  }

  now(): number {
    return Date.now() + this.offsetMs
  }

  setRosterMembers(members: readonly RosterMember[]): void {
    this.members = members
    this.directory?.follow(members)
  }

  watchStatus(uid: Uid, receive: (entry: RosterEntry | null) => void): Dispose {
    return this.followStatus(uid, 'view', receive)
  }

  async setLocation(location: PresenceLocation): Promise<void> {
    await this.session.setLocation(location)
  }

  async setT3Activity(active: boolean): Promise<void> {
    await this.session.setT3Activity(active)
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
    return this.isOpen() && this.skills.cast(cast)
  }

  watchSkillCasts(receive: ReceiveSkillCast): Dispose {
    return this.skills.watch(receive)
  }

  readSkillPart(uid: Uid, revision: number, part: 'effect' | 'visual'): Promise<unknown> {
    return this.skills.read(uid, revision, part)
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

  watchInteractions(skinId: string, receive: (sessions: InteractionSessions) => void): Dispose {
    return this.feeds.watch(this.interactionFeed(skinId), 'detect', receive, (error) =>
      console.warn('Object interaction feed failed', error),
    )
  }

  private interactionFeed(skinId: string): FeedKey<InteractionSessions> {
    const path = `${RTDB_PATHS.interactions}/${skinId}`
    return {
      id: `rtdb:${path}`,
      gate: { area: 'lobby' },
      open: (deliver) =>
        onValue(ref(this.database, path), (snapshot) =>
          deliver(liveInteractions(snapshot.val(), this.now())),
        ),
    }
  }

  async claimInteraction(
    binding: ObjectPresetBinding,
    anchorId: string,
    phaseId: string,
  ): Promise<InteractionSession | null> {
    if (!this.started || this.inGame || !this.tab.isActive()) return null
    const target = this.interactionRef(binding.skinId, binding.objectId, anchorId)
    const sessionId = crypto.randomUUID()
    const result = await runTransaction(
      target,
      (raw: unknown) => {
        const parsed = InteractionSessionSchema.safeParse(raw)
        const now = Math.round(this.now())
        if (parsed.success && parsed.data.leaseExpiresAt > now) return
        return {
          sessionId,
          actorUid: this.uid,
          objectId: binding.objectId,
          anchorId,
          presetId: binding.presetId,
          versionId: binding.versionId,
          phaseId,
          phaseRevision: 0,
          phaseStartedAt: serverTimestamp(),
          leaseExpiresAt: now + 12_000,
        }
      },
      { applyLocally: false },
    )
    const parsed = InteractionSessionSchema.safeParse(result.snapshot.val())
    return result.committed && parsed.success && parsed.data.sessionId === sessionId
      ? parsed.data
      : null
  }

  async advanceInteraction(
    skinId: string,
    current: InteractionSession,
    phaseId: string,
    restartClock: boolean,
  ): Promise<InteractionSession | null> {
    const target = this.interactionRef(skinId, current.objectId, current.anchorId)
    const result = await runTransaction(
      target,
      (raw: unknown) => {
        const parsed = InteractionSessionSchema.safeParse(raw ?? current)
        const now = Math.round(this.now())
        if (
          !parsed.success ||
          parsed.data.sessionId !== current.sessionId ||
          parsed.data.actorUid !== this.uid ||
          parsed.data.phaseRevision !== current.phaseRevision ||
          parsed.data.leaseExpiresAt <= now
        )
          return
        return {
          ...parsed.data,
          phaseId,
          phaseRevision: parsed.data.phaseRevision + 1,
          phaseStartedAt: restartClock ? serverTimestamp() : parsed.data.phaseStartedAt,
          leaseExpiresAt: now + 12_000,
        }
      },
      { applyLocally: false },
    )
    const parsed = InteractionSessionSchema.safeParse(result.snapshot.val())
    return result.committed && parsed.success && parsed.data.sessionId === current.sessionId
      ? parsed.data
      : null
  }

  async releaseInteraction(skinId: string, current: InteractionSession): Promise<void> {
    const target = this.interactionRef(skinId, current.objectId, current.anchorId)
    await runTransaction(
      target,
      (raw: unknown) => {
        const parsed = InteractionSessionSchema.safeParse(raw ?? current)
        return parsed.success && parsed.data.sessionId === current.sessionId ? null : undefined
      },
      { applyLocally: false },
    )
  }

  private interactionRef(skinId: string, objectId: string, anchorId: string): DatabaseReference {
    return ref(this.database, `${RTDB_PATHS.interactions}/${skinId}/${objectId}/${anchorId}`)
  }

  private syncGates(): void {
    this.publisher.setEnabled(this.isOpen())
    this.feeds.setArea(this.started ? (this.inGame ? 'game' : 'lobby') : null)
  }

  private async registerSession(): Promise<void> {
    try {
      await this.session.connect(() =>
        Promise.all([
          this.skills.registerDisconnect(),
          this.shots.registerDisconnect(),
          this.effects.registerDisconnect(),
        ]),
      )
    } catch (error) {
      console.warn('Presence session registration failed', error)
    }
  }

  private followStatus(
    uid: Uid,
    interest: 'focus' | 'view',
    receive: (entry: RosterEntry | null) => void,
  ): Dispose {
    const path = `${RTDB_PATHS.status}/${uid}`
    return this.feeds.watch(
      {
        id: `rtdb:${path}`,
        gate: { area: 'lobby' },
        open: (forward, fail) =>
          onValue(
            ref(this.database, path),
            (snapshot) => forward(buildRoster({ [uid]: snapshot.val() })[uid] ?? null),
            fail,
          ),
      },
      interest,
      receive,
      (error) => console.warn('Detailed presence feed failed', error),
    )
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

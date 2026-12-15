import { PROJECTILE_RULES } from '@/shared/constants.ts'
import { activeCrownUid, formatDeskSign } from '@/shared/helpers/office.helper.ts'
import { LOBBY_CONFIG } from './constants.ts'
import { RemoteMotion } from '@/engine/interpolation.ts'
import { ARENA } from '@/shared/lobby/arena/arena.helper.ts'
import {
  arenaFrame,
  arenaTransition,
  type ArenaTransition,
} from '@/shared/lobby/arena/arena-life.helper.ts'
import type { LobbySnapshot } from './types.ts'
import type { InterestChange } from '@/engine/interest.helper.ts'
import type { LobbyEntity, MotionState, ProjectileLaunch } from '@/engine/types.ts'
import type {
  Dispose,
  GameActivityAction,
  KernelContext,
  OfficeSnapshot,
  PositionSample,
  RosterEntry,
  SessionPort,
} from '@/kernel/sdk.ts'

const FARM_ACTIVITIES: Record<
  GameActivityAction,
  { action: string; bubble: string; description: string }
> = {
  plant: { action: 'farm', bubble: '🌱 Planting', description: 'planting crops' },
  water: { action: 'farm', bubble: '💧 Watering', description: 'watering crops' },
  harvest: { action: 'celebrate', bubble: '🧺 Harvesting', description: 'collecting produce' },
  care: { action: 'interact', bubble: '♥ Farm care', description: 'caring for the farm' },
  fish: { action: 'interact', bubble: '🎣 Fishing', description: 'fishing' },
  process: { action: 'interact', bubble: '⚙ Preparing', description: 'preparing products' },
  decorate: { action: 'celebrate', bubble: '✨ Decorating', description: 'decorating' },
  visit: { action: 'walk', bubble: '👋 Visiting', description: 'visiting a farm' },
}

interface RemotePlayer {
  motion: RemoteMotion
  timestamp: number
  action?: string
  arena?: PositionSample['arena']
  transition?: ArenaTransition
}

class LobbyEntities {
  readonly bubbles = new Map<string, { text: string; until: number }>()
  private readonly remote = new Map<string, RemotePlayer>()
  private selfTransition?: ArenaTransition
  private readonly details = new Map<string, RosterEntry | null>()
  private readonly detailStops = new Map<string, Dispose>()
  private visible: ReadonlySet<string> = new Set()
  private session: SessionPort | null = null
  private officeSnapshot: OfficeSnapshot | null = null

  constructor(private readonly ctx: Pick<KernelContext, 'team'>) {}

  setOfficeSnapshot(snapshot: OfficeSnapshot | null): void {
    this.officeSnapshot = snapshot
  }

  follow(session: SessionPort, onProjectile: (shot: ProjectileLaunch) => void): Dispose {
    this.session = session
    this.syncDetails()
    const stops = [
      session.presence.watchPositions((uid, sample) => {
        if (uid !== session.me.uid) this.receive(uid, sample)
      }),
      session.presence.watchProjectiles((uid, shot) => {
        const lifetime = (PROJECTILE_RULES.rangeTiles / PROJECTILE_RULES.speedTilesPerSec) * 1000
        if (uid === session.me.uid || session.presence.now() - shot.t > lifetime) return
        onProjectile({ ownerId: uid, kind: shot.k, x: shot.x, y: shot.y, angleDeg: shot.a })
      }),
    ]
    return () => {
      stops.forEach((stop) => stop())
      this.session = null
      this.clearDetails()
    }
  }

  interest(change: InterestChange<string>): void {
    this.visible = change.inView
    this.syncDetails()
  }

  private syncDetails(): void {
    for (const [uid, stop] of this.detailStops) {
      if (this.visible.has(uid) && this.session) continue
      stop()
      this.detailStops.delete(uid)
      this.details.delete(uid)
    }
    if (!this.session) return
    for (const uid of this.visible) {
      if (uid === this.session.me.uid || this.detailStops.has(uid)) continue
      this.detailStops.set(
        uid,
        this.session.presence.watchStatus(uid, (entry) => this.details.set(uid, entry)),
      )
    }
  }

  private clearDetails(): void {
    for (const stop of this.detailStops.values()) stop()
    this.detailStops.clear()
    this.details.clear()
  }

  receive(uid: string, sample: PositionSample | null): void {
    if (!sample) {
      this.remote.delete(uid)
      return
    }
    const previous = this.remote.get(uid)
    if (previous && sample.t < previous.timestamp) return
    const down = sample.arena?.hp === 0
    const falling = down && previous?.arena?.hp !== 0
    const at = sample.arena
      ? Math.min(sample.t, this.session?.presence.now() ?? sample.t)
      : sample.t
    const motion = falling
      ? new RemoteMotion({ ...sample, m: false })
      : (previous?.motion ?? new RemoteMotion(sample))
    if (previous && !down) motion.push(sample)
    this.remote.set(uid, {
      motion,
      timestamp: sample.t,
      action: sample.m || down ? undefined : sample.action,
      arena: sample.arena,
      transition: arenaTransition(previous?.transition, sample.arena?.hp, at),
    })
  }

  clear(): void {
    this.clearDetails()
    this.remote.clear()
    this.selfTransition = undefined
    this.bubbles.clear()
    this.officeSnapshot = null
  }

  private selfFrame(arena: LobbySnapshot['arena'] | undefined, now: number, reduced: boolean) {
    const at = arena?.hp === 0 ? arena.respawnAt - ARENA.respawnMs : now
    this.selfTransition = arenaTransition(this.selfTransition, arena?.hp, at)
    return arenaFrame(this.selfTransition, now, reduced)
  }

  private resolveOfficeMeta(
    activeOffice: OfficeSnapshot | null,
    crownUid: string | null,
    uid: string,
  ): Pick<LobbyEntity, 'deskSign' | 'hasCrown'> {
    if (!activeOffice) return {}
    const deskSign = formatDeskSign(activeOffice.deskSigns[uid])
    return {
      ...(deskSign ? { deskSign } : {}),
      ...(crownUid === uid ? { hasCrown: true } : {}),
    }
  }

  current(
    motion: MotionState,
    deltaMs: number,
    now: number,
    me: SessionPort['me'],
    action: LobbyEntity['action'],
    arena: LobbySnapshot['arena'] | undefined,
    reduced: boolean,
    officeSnapshot?: OfficeSnapshot | null,
  ): LobbyEntity[] {
    this.bubbles.forEach((bubble, uid) => {
      if (bubble.until <= now) this.bubbles.delete(uid)
    })
    const activeOffice = officeSnapshot !== undefined ? officeSnapshot : this.officeSnapshot
    const crownUid = activeOffice ? activeCrownUid(activeOffice.roulette, now) : null
    const officeMeta = (uid: string) => this.resolveOfficeMeta(activeOffice, crownUid, uid)
    const team = this.ctx.team.get()
    const self = team.find((member) => member.isSelf) ?? me
    const entities: LobbyEntity[] = [
      {
        id: self.uid,
        spec: self.avatar,
        appearanceRef: self.appearanceRef,
        heightTiles: self.appearanceHeightTiles,
        motion,
        label: self.displayName,
        isSelf: true,
        online: true,
        bubble: this.bubbles.get(self.uid)?.text,
        action,
        arena,
        arenaFrame: this.selfFrame(arena, now, reduced),
        ...officeMeta(self.uid),
      },
    ]
    for (const member of team) {
      if (member.isSelf || !member.online) continue
      const entity =
        member.location?.area === 'game'
          ? this.buildFarmEntity(member, now, officeMeta)
          : this.buildRemoteEntity(member, deltaMs, now, reduced, officeMeta)
      if (entity) entities.push(entity)
    }
    return entities
  }

  private buildFarmEntity(
    member: ReturnType<KernelContext['team']['get']>[number],
    now: number,
    officeMeta: (uid: string) => Pick<LobbyEntity, 'deskSign' | 'hasCrown'>,
  ): LobbyEntity | null {
    if (member.location?.area !== 'game' || member.location.gameId !== 'qq-farm') return null
    const slot = Array.from(member.uid).reduce((sum, char) => sum + char.charCodeAt(0), 0) % 6
    const detail = this.details.get(member.uid)?.location
    const matchesRoom =
      detail?.area === 'game' &&
      detail.gameId === member.location.gameId &&
      detail.roomId === member.location.roomId
    const activity = matchesRoom ? detail.activity : undefined
    const visual = activity && activity.until > now ? FARM_ACTIVITIES[activity.action] : null
    return {
      id: member.uid,
      spec: member.avatar,
      appearanceRef: member.appearanceRef,
      heightTiles: member.appearanceHeightTiles,
      label: member.displayName,
      motion: {
        px: LOBBY_CONFIG.farmPresenceOrigin.x + (slot % 3),
        py: LOBBY_CONFIG.farmPresenceOrigin.y + Math.floor(slot / 3),
        facing: 'down',
        moving: false,
        frame: 0,
      },
      online: true,
      action: visual?.action ?? 'farm',
      bubble: visual?.bubble ?? '🌱 Farming',
      gameActivity: { gameId: 'qq-farm', description: visual?.description ?? 'farming' },
      ...officeMeta(member.uid),
    }
  }

  private buildRemoteEntity(
    member: ReturnType<KernelContext['team']['get']>[number],
    deltaMs: number,
    now: number,
    reduced: boolean,
    officeMeta: (uid: string) => Pick<LobbyEntity, 'deskSign' | 'hasCrown'>,
  ): LobbyEntity | null {
    const remote = this.remote.get(member.uid)
    if (!remote) return null
    return {
      id: member.uid,
      spec: member.avatar,
      appearanceRef: member.appearanceRef,
      heightTiles: member.appearanceHeightTiles,
      label: member.displayName,
      motion: remote.motion.update(deltaMs),
      online: true,
      bubble: this.bubbles.get(member.uid)?.text,
      action: remote.action,
      arena: remote.arena,
      arenaFrame: arenaFrame(remote.transition, now, reduced),
      ...officeMeta(member.uid),
    }
  }
}

export { LobbyEntities }

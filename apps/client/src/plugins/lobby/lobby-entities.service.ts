import { PROJECTILE_RULES } from '@/shared/constants.ts'
import { LOBBY_CONFIG } from './constants.ts'
import { RemoteMotion } from '@/engine/interpolation.ts'
import type { InterestChange } from '@/engine/interest.helper.ts'
import type { LobbyEntity, MotionState, ProjectileLaunch } from '@/engine/types.ts'
import type {
  Dispose,
  GameActivityAction,
  KernelContext,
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

class LobbyEntities {
  readonly bubbles = new Map<string, { text: string; until: number }>()
  private readonly remote = new Map<string, RemoteMotion>()
  private readonly remoteActions = new Map<string, string>()
  private readonly remoteArena = new Map<string, NonNullable<PositionSample['arena']>>()
  private readonly details = new Map<string, RosterEntry | null>()
  private readonly detailStops = new Map<string, Dispose>()
  private visible: ReadonlySet<string> = new Set()
  private session: SessionPort | null = null

  constructor(private readonly ctx: Pick<KernelContext, 'team'>) {}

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
    if (sample?.arena) this.remoteArena.set(uid, sample.arena)
    else this.remoteArena.delete(uid)
    if (sample?.action && !sample.m) this.remoteActions.set(uid, sample.action)
    else this.remoteActions.delete(uid)
    if (!sample) this.remote.delete(uid)
    else if (this.remote.has(uid)) this.remote.get(uid)!.push(sample)
    else this.remote.set(uid, new RemoteMotion(sample))
  }

  clear(): void {
    this.clearDetails()
    this.remote.clear()
    this.remoteActions.clear()
    this.remoteArena.clear()
    this.bubbles.clear()
  }

  current(
    motion: MotionState,
    deltaMs: number,
    now: number,
    me: SessionPort['me'],
    action: LobbyEntity['action'],
    arena?: LobbyEntity['arena'],
  ): LobbyEntity[] {
    this.bubbles.forEach((bubble, uid) => {
      if (bubble.until <= now) this.bubbles.delete(uid)
    })
    const team = this.ctx.team.get()
    const self = team.find((member) => member.isSelf) ?? me
    const entities: LobbyEntity[] = [
      {
        id: self.uid,
        spec: self.avatar,
        appearanceRef: self.appearanceRef,
        motion,
        label: self.displayName,
        isSelf: true,
        online: true,
        bubble: this.bubbles.get(self.uid)?.text,
        action,
        arena,
      },
    ]
    for (const member of team) {
      if (member.isSelf || !member.online) continue
      if (member.location?.area === 'game') {
        if (member.location.gameId === 'qq-farm') {
          const slot = Array.from(member.uid).reduce((sum, char) => sum + char.charCodeAt(0), 0) % 6
          const detail = this.details.get(member.uid)?.location
          const activity =
            detail?.area === 'game' &&
            detail.gameId === member.location.gameId &&
            detail.roomId === member.location.roomId
              ? detail.activity
              : undefined
          const visual = activity && activity.until > now ? FARM_ACTIVITIES[activity.action] : null
          entities.push({
            id: member.uid,
            spec: member.avatar,
            appearanceRef: member.appearanceRef,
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
          })
        }
        continue
      }
      const remote = this.remote.get(member.uid)
      if (!remote) continue
      entities.push({
        id: member.uid,
        spec: member.avatar,
        appearanceRef: member.appearanceRef,
        label: member.displayName,
        motion: remote.update(deltaMs),
        online: true,
        bubble: this.bubbles.get(member.uid)?.text,
        action: this.remoteActions.get(member.uid),
        arena: this.remoteArena.get(member.uid),
      })
    }
    return entities
  }
}

export { LobbyEntities }

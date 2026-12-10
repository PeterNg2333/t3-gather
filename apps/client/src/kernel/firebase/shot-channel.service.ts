import {
  onDisconnect,
  ref,
  remove,
  set,
  type Database,
  type DatabaseReference,
} from 'firebase/database'
import { PRESENCE_SYNC, RTDB_PATHS } from '@/kernel/firebase/constants.ts'
import { LobbyFeed } from '@/kernel/firebase/position.service.ts'
import { watchFreshChildren } from '@/kernel/firebase/presence.helper.ts'
import type { FeedRegistry } from '@/kernel/ports/feed.port.ts'
import type { ProjectileThrow, ReceiveProjectile } from '@/kernel/ports/presence.port.ts'
import { PROJECTILE_RULES } from '@/shared/constants.ts'
import { ProjectileShotSchema } from '@/shared/data/presence.dto.ts'
import type { Dispose, Uid } from '@/shared/types.ts'

class ShotChannel {
  private readonly ownFxRef: DatabaseReference
  private readonly projectiles: LobbyFeed<Parameters<ReceiveProjectile>>
  private shotSequence = 0
  private lastShotAt = Number.NEGATIVE_INFINITY

  constructor(
    database: Database,
    uid: Uid,
    private readonly now: () => number,
    feeds: FeedRegistry,
  ) {
    this.ownFxRef = ref(database, `${RTDB_PATHS.fx}/${uid}`)
    const base = {
      database,
      selfUid: uid,
      now,
      staleMs: PRESENCE_SYNC.projectileStaleMs,
    }
    this.projectiles = new LobbyFeed(feeds, 'detect', RTDB_PATHS.fx, (receive) =>
      watchFreshChildren({ ...base, path: RTDB_PATHS.fx, schema: ProjectileShotSchema }, receive),
    )
  }

  async registerDisconnect(): Promise<void> {
    await onDisconnect(this.ownFxRef).remove()
  }

  async leave(): Promise<void> {
    await Promise.all([onDisconnect(this.ownFxRef).cancel(), remove(this.ownFxRef)])
  }

  throwProjectile(shot: ProjectileThrow): boolean {
    const now = this.now()
    if (now - this.lastShotAt < PROJECTILE_RULES.cooldownMs) return false
    this.lastShotAt = now
    set(this.ownFxRef, { k: shot.k, ...this.aim(shot, now, ++this.shotSequence) }).catch((error) =>
      console.warn('Projectile write failed', error),
    )
    return true
  }

  watchProjectiles(receive: ReceiveProjectile): Dispose {
    return this.projectiles.watch(receive)
  }

  private aim(shot: { x: number; y: number; a: number }, now: number, sequence: number) {
    const precision = PRESENCE_SYNC.projectilePrecision
    return {
      x: Math.round(shot.x * precision) / precision,
      y: Math.round(shot.y * precision) / precision,
      a: ((Math.round(shot.a) % 360) + 360) % 360,
      t: Math.round(now),
      n: sequence,
    }
  }
}

export { ShotChannel }

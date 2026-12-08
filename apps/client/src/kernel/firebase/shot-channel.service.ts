import {
  onDisconnect,
  ref,
  remove,
  set,
  type Database,
  type DatabaseReference,
} from 'firebase/database'
import { PRESENCE_SYNC, RTDB_PATHS } from '@/kernel/firebase/constants.ts'
import { GatedFeed } from '@/kernel/firebase/position.service.ts'
import { watchFreshChildren } from '@/kernel/firebase/presence.helper.ts'
import type {
  ProjectileThrow,
  ReceiveProjectile,
  ReceiveSkillCast,
  SkillCastInput,
} from '@/kernel/ports/presence.port.ts'
import { PROJECTILE_RULES } from '@/shared/constants.ts'
import { ProjectileShotSchema, SkillCastSchema } from '@/shared/data/presence.dto.ts'
import type { Dispose, Uid } from '@/shared/types.ts'

class ShotChannel {
  private readonly ownFxRef: DatabaseReference
  private readonly ownSkillRef: DatabaseReference
  private readonly projectiles: GatedFeed<Parameters<ReceiveProjectile>>
  private readonly skills: GatedFeed<Parameters<ReceiveSkillCast>>
  private shotSequence = 0
  private skillSequence = 0
  private lastShotAt = Number.NEGATIVE_INFINITY
  private lastSkillAt = Number.NEGATIVE_INFINITY

  constructor(
    database: Database,
    uid: Uid,
    private readonly now: () => number,
  ) {
    this.ownFxRef = ref(database, `${RTDB_PATHS.fx}/${uid}`)
    this.ownSkillRef = ref(database, `${RTDB_PATHS.skillFx}/${uid}`)
    const base = {
      database,
      selfUid: uid,
      now,
      staleMs: PRESENCE_SYNC.projectileStaleMs,
    }
    this.projectiles = new GatedFeed((receive) =>
      watchFreshChildren({ ...base, path: RTDB_PATHS.fx, schema: ProjectileShotSchema }, receive),
    )
    this.skills = new GatedFeed((receive) =>
      watchFreshChildren({ ...base, path: RTDB_PATHS.skillFx, schema: SkillCastSchema }, receive),
    )
  }

  setOpen(open: boolean): void {
    this.projectiles.setOpen(open)
    this.skills.setOpen(open)
  }

  async registerDisconnect(): Promise<void> {
    await Promise.all([
      onDisconnect(this.ownFxRef).remove(),
      onDisconnect(this.ownSkillRef).remove(),
    ])
  }

  async leave(): Promise<void> {
    await Promise.all([
      onDisconnect(this.ownFxRef).cancel(),
      onDisconnect(this.ownSkillRef).cancel(),
      remove(this.ownFxRef),
      remove(this.ownSkillRef),
    ])
  }

  throwProjectile(shot: ProjectileThrow): boolean {
    const now = this.now()
    if (now - this.lastShotAt < PROJECTILE_RULES.cooldownMs) return false
    this.lastShotAt = now
    this.write(
      this.ownFxRef,
      { k: shot.k, ...this.aim(shot, now, ++this.shotSequence) },
      'Projectile write failed',
    )
    return true
  }

  castSkill(cast: SkillCastInput): boolean {
    const now = this.now()
    if (now - this.lastSkillAt < cast.cooldownMs) return false
    this.lastSkillAt = now
    this.write(
      this.ownSkillRef,
      { k: 'skill', ...this.aim(cast, now, ++this.skillSequence), s: cast.s },
      'Skill cast write failed',
    )
    return true
  }

  watchProjectiles(receive: ReceiveProjectile): Dispose {
    return this.projectiles.watch(receive)
  }

  watchSkillCasts(receive: ReceiveSkillCast): Dispose {
    return this.skills.watch(receive)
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

  private write(target: DatabaseReference, value: object, failure: string): void {
    set(target, value).catch((error) => console.warn(failure, error))
  }
}

export { ShotChannel }

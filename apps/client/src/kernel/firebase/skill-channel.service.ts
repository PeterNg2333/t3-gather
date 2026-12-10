import { get, onDisconnect, ref, remove, update, type Database } from 'firebase/database'
import * as z from 'zod/mini'
import { PRESENCE_SYNC, RTDB_PATHS } from '@/kernel/firebase/constants.ts'
import { LobbyFeed } from '@/kernel/firebase/position.service.ts'
import { watchFreshChildren } from '@/kernel/firebase/presence.helper.ts'
import type { FeedRegistry } from '@/kernel/ports/feed.port.ts'
import type { ReceiveSkillCast, SkillCastInput } from '@/kernel/ports/presence.port.ts'
import { SkillCastSchema } from '@/shared/data/presence.dto.ts'
import { SKILL_TRANSFER } from '@/shared/lobby/skill/skill.constants.ts'
import type { Dispose, Uid } from '@/shared/types.ts'

const SkillPartSchema = z.object({
  s: z.int().check(z.gte(1)),
  spec: z.unknown(),
})

class SkillChannel {
  private readonly feed: LobbyFeed<Parameters<ReceiveSkillCast>>
  private sequence = 0
  private publishedRevision: number | null = null
  private connection = 0
  private lastCastAt = Number.NEGATIVE_INFINITY

  constructor(
    private readonly database: Database,
    private readonly uid: Uid,
    private readonly now: () => number,
    feeds: FeedRegistry,
  ) {
    this.feed = new LobbyFeed(feeds, 'detect', RTDB_PATHS.skillFx, (receive) =>
      watchFreshChildren(
        {
          database,
          path: RTDB_PATHS.skillFx,
          selfUid: uid,
          now,
          staleMs: PRESENCE_SYNC.projectileStaleMs,
          schema: SkillCastSchema,
        },
        receive,
      ),
    )
  }

  watch(receive: ReceiveSkillCast): Dispose {
    return this.feed.watch(receive)
  }

  async registerDisconnect(): Promise<void> {
    this.publishedRevision = null
    this.connection += 1
    await onDisconnect(ref(this.database, `${RTDB_PATHS.skillFx}/${this.uid}`)).remove()
  }

  async leave(): Promise<void> {
    this.publishedRevision = null
    this.connection += 1
    const target = ref(this.database, `${RTDB_PATHS.skillFx}/${this.uid}`)
    await onDisconnect(target).cancel()
    await remove(target)
  }

  cast(cast: SkillCastInput): boolean {
    const now = this.now()
    if (now - this.lastCastAt < cast.cooldownMs) return false
    const precision = PRESENCE_SYNC.projectilePrecision
    const writes: Record<string, unknown> = {
      [`${RTDB_PATHS.skillFx}/${this.uid}`]: {
        k: 'skill',
        s: cast.s,
        x: Math.round(cast.x * precision) / precision,
        y: Math.round(cast.y * precision) / precision,
        a: ((Math.round(cast.a) % 360) + 360) % 360,
        t: Math.round(now),
        n: ++this.sequence,
      },
    }
    if (this.publishedRevision !== cast.s) {
      const effect = JSON.stringify(cast.effect)
      const visual = JSON.stringify(cast.visual)
      if (
        effect.length > SKILL_TRANSFER.effectJsonMax ||
        visual.length > SKILL_TRANSFER.visualJsonMax
      )
        return false
      writes[`${RTDB_PATHS.skillEffects}/${this.uid}`] = { s: cast.s, spec: cast.effect }
      writes[`${RTDB_PATHS.skillVisuals}/${this.uid}`] = { s: cast.s, spec: visual }
    }
    this.lastCastAt = now
    const connection = this.connection
    update(ref(this.database), writes)
      .then(() => {
        if (this.connection === connection) this.publishedRevision = cast.s
      })
      .catch((error) => console.warn('Skill cast write failed', error))
    return true
  }

  async read(uid: Uid, revision: number, part: 'effect' | 'visual'): Promise<unknown> {
    const path = part === 'effect' ? RTDB_PATHS.skillEffects : RTDB_PATHS.skillVisuals
    const parsed = SkillPartSchema.safeParse(
      (await get(ref(this.database, `${path}/${uid}`))).val(),
    )
    if (!parsed.success || parsed.data.s !== revision) return null
    if (part === 'effect') return parsed.data.spec
    if (
      typeof parsed.data.spec !== 'string' ||
      parsed.data.spec.length > SKILL_TRANSFER.visualJsonMax
    )
      return null
    try {
      return JSON.parse(parsed.data.spec) as unknown
    } catch {
      return null
    }
  }
}

export { SkillChannel }

import {
  get,
  onDisconnect,
  onValue,
  ref,
  serverTimestamp,
  update,
  type Database,
} from 'firebase/database'
import { PRESENCE_SYNC, RTDB_PATHS } from '@/kernel/firebase/constants.ts'
import { LobbyFeed } from '@/kernel/firebase/position.service.ts'
import { watchFreshChildren } from '@/kernel/firebase/presence.helper.ts'
import type { FeedKey, FeedRegistry } from '@/kernel/ports/feed.port.ts'
import type { EffectCast, ReceiveEffect, ReceiveQuota } from '@/kernel/ports/presence.port.ts'
import {
  EffectBodySchema,
  EffectPointerSchema,
  EffectQuotaSchema,
} from '@/shared/data/presence.dto.ts'
import { dayIndex, type EffectQuota } from '@/shared/lobby/fx/fx-quota.helper.ts'
import type { Dispose, Uid } from '@/shared/types.ts'

class EffectChannel {
  private readonly feed: LobbyFeed<Parameters<ReceiveEffect>>
  private readonly quota: FeedKey<EffectQuota | null>
  private clearTimer: ReturnType<typeof setTimeout> | null = null

  constructor(
    private readonly database: Database,
    private readonly uid: Uid,
    private readonly now: () => number,
    private readonly feeds: FeedRegistry,
  ) {
    this.quota = {
      id: `rtdb:${RTDB_PATHS.aifxQuota}/${uid}`,
      open: (deliver) =>
        onValue(this.ownRef(RTDB_PATHS.aifxQuota), (snapshot) => {
          const parsed = EffectQuotaSchema.safeParse(snapshot.val())
          deliver(parsed.success ? parsed.data : null)
        }),
    }
    this.feed = new LobbyFeed(feeds, 'view', RTDB_PATHS.aifx, (receive) =>
      watchFreshChildren(
        {
          database,
          path: RTDB_PATHS.aifx,
          schema: EffectPointerSchema,
          selfUid: uid,
          now,
          staleMs: PRESENCE_SYNC.effectStaleMs,
        },
        receive,
      ),
    )
  }

  watch(receive: ReceiveEffect): Dispose {
    return this.feed.watch(receive)
  }

  async registerDisconnect(): Promise<void> {
    await onDisconnect(this.ownRef(RTDB_PATHS.aifx)).remove()
    await onDisconnect(this.ownRef(RTDB_PATHS.aifxBody)).remove()
  }

  async leave(): Promise<void> {
    this.cancelClear()
    await Promise.all([
      onDisconnect(this.ownRef(RTDB_PATHS.aifx)).cancel(),
      onDisconnect(this.ownRef(RTDB_PATHS.aifxBody)).cancel(),
      this.clear(),
    ])
  }

  async publish(cast: EffectCast, quota: EffectQuota | null): Promise<void> {
    const precision = PRESENCE_SYNC.projectilePrecision
    const day = dayIndex(this.now())
    const stamp = serverTimestamp()
    this.cancelClear()
    await update(ref(this.database), {
      [`${RTDB_PATHS.aifx}/${this.uid}`]: {
        t: stamp,
        x: Math.round(cast.x * precision) / precision,
        y: Math.round(cast.y * precision) / precision,
      },
      [`${RTDB_PATHS.aifxBody}/${this.uid}`]: { t: stamp, spec: cast.spec },
      [`${RTDB_PATHS.aifxQuota}/${this.uid}`]: {
        t: stamp,
        d: day,
        c: quota !== null && quota.d === day ? quota.c + 1 : 1,
      },
    })
    this.clearTimer = setTimeout(() => {
      this.clearTimer = null
      this.clear().catch((error) => console.warn('Effect cleanup failed', error))
    }, cast.clearAfterMs)
  }

  async read(uid: Uid, t: number): Promise<unknown> {
    const parsed = EffectBodySchema.safeParse(
      (await get(ref(this.database, `${RTDB_PATHS.aifxBody}/${uid}`))).val(),
    )
    return parsed.success && parsed.data.t === t ? parsed.data.spec : null
  }

  watchQuota(receive: ReceiveQuota): Dispose {
    return this.feeds.watch(this.quota, 'focus', receive, (error) =>
      console.warn('Effect quota feed failed', error),
    )
  }

  private ownRef(path: string) {
    return ref(this.database, `${path}/${this.uid}`)
  }

  private clear(): Promise<void> {
    return update(ref(this.database), {
      [`${RTDB_PATHS.aifx}/${this.uid}`]: null,
      [`${RTDB_PATHS.aifxBody}/${this.uid}`]: null,
    })
  }

  private cancelClear(): void {
    if (this.clearTimer) clearTimeout(this.clearTimer)
    this.clearTimer = null
  }
}

export { EffectChannel }

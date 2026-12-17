import type { Dispose, KernelContext, SessionPort } from '@/kernel/sdk.ts'
import { readEffectSpec } from '@/shared/lobby/fx/fx-spec.dto.ts'
import { FX_RUNTIME } from '@/shared/lobby/fx/fx.constants.ts'
import type { EffectSpec } from '@/shared/lobby/fx/fx.types.ts'
import type { FxPrefs } from './fx-prefs.service.ts'
import { SpecCache } from '@/plugins/lobby/cache/spec-cache.service.ts'

interface FxViewer {
  playEffectAt(
    spec: EffectSpec,
    at: { x: number; y: number },
    options: { reduced: boolean; skipMs: number },
  ): boolean
}

const FX_BROADCAST = { cacheName: 'gather:fx-effects', cacheLimit: 16 } as const

class FxBroadcastService {
  private readonly stops: Dispose[]
  private stopWatch: Dispose = () => {}
  private session: SessionPort | null = null
  private seen = new Map<string, number>()

  constructor(
    ctx: Pick<KernelContext, 'session'>,
    private readonly viewer: FxViewer,
    private readonly prefs: FxPrefs,
    private readonly cache = new SpecCache<EffectSpec>({
      name: FX_BROADCAST.cacheName,
      limit: FX_BROADCAST.cacheLimit,
      parse: readEffectSpec,
    }),
  ) {
    this.stops = [ctx.session.subscribe((session) => this.follow(session))]
    this.follow(ctx.session.get())
  }

  private sameSession(session: SessionPort | null): boolean {
    return (
      session !== null &&
      session.presence === this.session?.presence &&
      session.me.uid === this.session?.me.uid
    )
  }

  private follow(session: SessionPort | null): void {
    if (this.sameSession(session)) {
      this.session = session
      return
    }
    this.stopWatch()
    this.stopWatch = () => {}
    this.seen = new Map()
    this.cache.forget()
    this.session = session
    this.prefs.useUser(session?.me.uid ?? null)
    if (!session) return
    this.stopWatch = session.presence.watchEffects((uid, pointer) => {
      if (this.prefs.get().muted || this.seen.get(uid) === pointer.t) return
      this.seen.set(uid, pointer.t)
      void this.cache
        .load(`${uid}:${pointer.t}`, () => session.presence.readEffect(uid, pointer.t))
        .then((spec) => {
          const age = Math.max(0, session.presence.now() - pointer.t)
          if (!spec || !this.sameSession(session) || this.prefs.get().muted) return
          if (age >= spec.durationMs + FX_RUNTIME.endGraceMs) return
          this.viewer.playEffectAt(
            spec,
            { x: pointer.x, y: pointer.y },
            { reduced: this.prefs.get().reduceFlashing, skipMs: age },
          )
        })
    })
  }

  dispose(): void {
    this.stops.forEach((stop) => stop())
    this.stopWatch()
    this.session = null
  }
}

export { FxBroadcastService }

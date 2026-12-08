import type { Dispose, KernelContext, SessionPort } from '@/kernel/sdk.ts'
import { parseEffectSpec, payloadFits } from '@/shared/lobby/fx-spec.dto.ts'
import { FX_RUNTIME } from '@/shared/lobby/fx.constants.ts'
import type { EffectSpec } from '@/shared/lobby/fx.types.ts'
import type { FxPrefs } from './fx-prefs.service.ts'

interface FxViewer {
  playEffectAt(
    spec: EffectSpec,
    at: { x: number; y: number },
    options: { reduced: boolean; skipMs: number },
  ): boolean
}

class FxBroadcastService {
  private readonly stops: Dispose[]
  private stopWatch: Dispose = () => {}
  private session: SessionPort | null = null
  private seen = new Map<string, number>()

  constructor(
    ctx: Pick<KernelContext, 'session'>,
    private readonly viewer: FxViewer,
    private readonly prefs: FxPrefs,
  ) {
    this.stops = [ctx.session.subscribe((session) => this.follow(session))]
    this.follow(ctx.session.get())
  }

  private follow(session: SessionPort | null): void {
    if (session?.presence === this.session?.presence && session?.me.uid === this.session?.me.uid)
      return
    this.stopWatch()
    this.stopWatch = () => {}
    this.seen = new Map()
    this.session = session
    this.prefs.useUser(session?.me.uid ?? null)
    if (!session) return
    this.stopWatch = session.presence.watchEffects((uid, effect) => {
      if (this.prefs.get().muted || this.seen.get(uid) === effect.t) return
      this.seen.set(uid, effect.t)
      if (!payloadFits(effect.spec)) return
      const parsed = parseEffectSpec(effect.spec)
      if (!parsed.ok) return
      const age = Math.max(0, session.presence.now() - effect.t)
      if (age >= parsed.spec.durationMs + FX_RUNTIME.endGraceMs) return
      this.viewer.playEffectAt(
        parsed.spec,
        { x: effect.x, y: effect.y },
        { reduced: this.prefs.get().reduceFlashing, skipMs: age },
      )
    })
  }

  dispose(): void {
    this.stops.forEach((stop) => stop())
    this.stopWatch()
  }
}

export { FxBroadcastService }

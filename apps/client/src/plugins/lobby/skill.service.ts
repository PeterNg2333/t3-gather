import { SERVER_TIME, type Dispose, type KernelContext, type SessionPort } from '@/kernel/sdk.ts'
import { FX_RUNTIME, SKILL_LIMITS } from '@/shared/lobby/fx.constants.ts'
import type { SkillDoc, SkillSpec, EffectSpec } from '@/shared/lobby/fx.types.ts'
import { parseSkillSpec, skillToEffect } from '@/shared/lobby/skill-spec.dto.ts'
import type { FxPrefs } from './fx-prefs.service.ts'

interface SkillViewer {
  selfPosition(): { x: number; y: number } | null
  playEffectAt(
    spec: EffectSpec,
    at: { x: number; y: number },
    options: { reduced: boolean; skipMs: number },
  ): boolean
}

type CastResult = 'cast' | 'none' | 'cooldown' | 'closed'

const SKILL_SERVICE = {
  cacheMax: 64,
  castGraceMs: 250,
  fetchTimeoutMs: 4000,
} as const

class SkillService {
  private readonly stops: Dispose[]
  private readonly listeners = new Set<() => void>()
  private stopSession: Dispose = () => {}
  private session: SessionPort | null = null
  private doc: SkillDoc | null = null
  private cache = new Map<string, Promise<SkillSpec | null>>()
  private lastCast = new Map<string, { n: number; t: number }>()
  private lastOwnCastAt = Number.NEGATIVE_INFINITY

  constructor(
    private readonly ctx: Pick<KernelContext, 'session'>,
    private readonly viewer: SkillViewer,
    private readonly prefs: FxPrefs,
  ) {
    this.stops = [ctx.session.subscribe((session) => this.follow(session))]
    this.follow(ctx.session.get())
  }

  readonly subscribe = (listener: () => void): Dispose => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  mine(): SkillDoc | null {
    return this.doc
  }

  readyInMs(): number {
    const session = this.session
    if (!this.doc || !session) return 0
    return Math.max(0, this.doc.generatedAt + SKILL_LIMITS.saveCooldownMs - session.presence.now())
  }

  async save(spec: SkillSpec): Promise<void> {
    const session = this.session
    if (!session) throw new Error('Not signed in.')
    await session.data.set(
      { collection: 'skills', id: session.me.uid },
      { revision: (this.doc?.revision ?? 0) + 1, generatedAt: SERVER_TIME, spec },
    )
  }

  castMine(angleDeg: number): CastResult {
    const session = this.session
    const doc = this.doc
    const at = this.viewer.selfPosition()
    if (!session || !doc || !at) return 'none'
    const parsed = parseSkillSpec(doc.spec)
    if (!parsed.ok) return 'none'
    const now = session.presence.now()
    if (now - this.lastOwnCastAt < parsed.spec.cooldownMs) return 'cooldown'
    const sent = session.presence.castSkill({
      ...at,
      a: angleDeg,
      s: doc.revision,
      cooldownMs: parsed.spec.cooldownMs,
    })
    if (!sent) return 'closed'
    this.lastOwnCastAt = now
    this.viewer.playEffectAt(skillToEffect(parsed.spec), at, {
      reduced: this.prefs.get().reduceFlashing,
      skipMs: 0,
    })
    return 'cast'
  }

  dispose(): void {
    this.stops.forEach((stop) => stop())
    this.stopSession()
    this.cache.clear()
  }

  private follow(session: SessionPort | null): void {
    if (
      session?.presence === this.session?.presence &&
      session?.data === this.session?.data &&
      session?.me.uid === this.session?.me.uid
    ) {
      this.session = session
      return
    }
    this.stopSession()
    this.stopSession = () => {}
    this.session = session
    this.doc = null
    this.cache.clear()
    this.lastCast.clear()
    this.lastOwnCastAt = Number.NEGATIVE_INFINITY
    this.emit()
    if (!session) return
    const stops = [
      session.data.watchDoc(
        { collection: 'skills', id: session.me.uid },
        (doc) => {
          this.doc = doc
          this.emit()
        },
        (error) => console.warn('Skill watch failed', error),
      ),
      session.presence.watchSkillCasts((uid, cast) => {
        if (this.prefs.get().muted) return
        const previous = this.lastCast.get(uid)
        if (previous && previous.n === cast.n && previous.t === cast.t) return
        this.lastCast.set(uid, { n: cast.n, t: cast.t })
        void this.fetch(uid, cast.s).then((spec) => {
          if (!spec) return
          if (previous && cast.t - previous.t < spec.cooldownMs - SKILL_SERVICE.castGraceMs) return
          const age = Math.max(0, session.presence.now() - cast.t)
          if (age >= FX_RUNTIME.endGraceMs + SKILL_LIMITS.phaseMs + SKILL_LIMITS.castMs.max) return
          this.viewer.playEffectAt(
            skillToEffect(spec),
            { x: cast.x, y: cast.y },
            { reduced: this.prefs.get().reduceFlashing, skipMs: age },
          )
        })
      }),
    ]
    this.stopSession = () => stops.forEach((stop) => stop())
  }

  private fetch(uid: string, revision: number): Promise<SkillSpec | null> {
    const data = this.session?.data
    if (!data) return Promise.resolve(null)
    const key = `${uid}:${revision}`
    const cached = this.cache.get(key)
    if (cached) return cached
    const request = new Promise<SkillSpec | null>((resolve) => {
      let stop: Dispose = () => {}
      let done = false
      const finish = (spec: SkillSpec | null) => {
        if (done) return
        done = true
        clearTimeout(timer)
        queueMicrotask(() => stop())
        resolve(spec)
      }
      const timer = setTimeout(() => finish(null), SKILL_SERVICE.fetchTimeoutMs)
      stop = data.watchDoc(
        { collection: 'skills', id: uid },
        (doc) => {
          if (!doc) return
          const parsed = doc.revision === revision ? parseSkillSpec(doc.spec) : null
          finish(parsed?.ok ? parsed.spec : null)
        },
        () => finish(null),
      )
    })
    this.cache.set(key, request)
    if (this.cache.size > SKILL_SERVICE.cacheMax) this.cache.delete(this.cache.keys().next().value!)
    void request.then((spec) => {
      if (!spec) this.cache.delete(key)
    })
    return request
  }

  private emit(): void {
    this.listeners.forEach((listener) => listener())
  }
}

export { SkillService }
export type { CastResult, SkillViewer }

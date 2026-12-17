import type { Dispose, KernelContext, SessionPort } from '@/kernel/sdk.ts'
import type { SkillCast } from '@/shared/data/presence.dto.ts'
import { FX_RUNTIME } from '@/shared/lobby/fx/fx.constants.ts'
import { SKILL_LIMITS } from '@/shared/lobby/skill/skill.constants.ts'
import type { SkillEffect, SkillVisual } from '@/shared/lobby/skill/skill.types.ts'
import { readSkillEffect } from '@/shared/lobby/skill/skill-effect.dto.ts'
import { readSkillVisual } from '@/shared/lobby/skill/skill-spec.dto.ts'
import type { FxPrefs } from '@/plugins/lobby/fx/fx-prefs.service.ts'
import { SpecCache } from '@/plugins/lobby/cache/spec-cache.service.ts'
import type { SkillArena, SkillViewer } from '@/plugins/lobby/types.ts'

const SKILL_FEED = {
  effectCacheName: 'gather:skill-effects',
  visualCacheName: 'gather:skill-visuals',
  cacheLimit: 64,
  castGraceMs: 250,
  fetchTimeoutMs: 4000,
  futureGraceMs: 1000,
} as const

class SkillCastFeed {
  private readonly stops: Dispose[]
  private readonly timers = new Set<ReturnType<typeof setTimeout>>()
  private readonly pendingFetches = new Set<() => void>()
  private stopWatch: Dispose = () => {}
  private session: SessionPort | null = null
  private lastCast = new Map<string, { n: number; t: number }>()
  private accepted = new Map<string, number>()

  constructor(
    ctx: Pick<KernelContext, 'session'>,
    private readonly viewer: SkillViewer,
    private readonly prefs: FxPrefs,
    private readonly arena: SkillArena | null = null,
    private readonly cache = new SpecCache<SkillEffect>({
      name: SKILL_FEED.effectCacheName,
      limit: SKILL_FEED.cacheLimit,
      parse: readSkillEffect,
    }),
    private readonly visuals = new SpecCache<SkillVisual>({
      name: SKILL_FEED.visualCacheName,
      limit: SKILL_FEED.cacheLimit,
      parse: readSkillVisual,
    }),
  ) {
    this.stops = [ctx.session.subscribe((session) => this.follow(session))]
    this.follow(ctx.session.get())
  }

  dispose(): void {
    this.stops.forEach((stop) => stop())
    this.follow(null)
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
    this.timers.forEach((timer) => clearTimeout(timer))
    this.timers.clear()
    this.pendingFetches.forEach((cancel) => cancel())
    this.pendingFetches.clear()
    this.lastCast.clear()
    this.accepted.clear()
    this.cache.forget()
    this.visuals.forget()
    this.session = session
    this.stopWatch = session
      ? session.presence.watchSkillCasts((uid, cast) => this.receive(session, uid, cast))
      : () => {}
  }

  private receive(session: SessionPort, uid: string, cast: SkillCast): void {
    const received = session.presence.now()
    const age = received - cast.t
    const previous = this.lastCast.get(uid)
    if (age < -SKILL_FEED.futureGraceMs || (previous?.n === cast.n && previous.t === cast.t)) return
    this.lastCast.set(uid, { n: cast.n, t: cast.t })
    if (this.prefs.get().muted && !this.arena) return
    void this.cache
      .load(`${uid}:${cast.s}`, () => this.fetch(session, uid, cast.s, 'effect'))
      .then((spec) => {
        if (!spec || !this.sameSession(session)) return
        const last = this.accepted.get(uid)
        if (last !== undefined && received - last < spec.cooldownMs - SKILL_FEED.castGraceMs) return
        this.accepted.set(uid, received)
        const elapsed = Math.max(0, session.presence.now() - cast.t)
        this.scheduleHits(uid, spec, cast, elapsed)
        this.playVisual(session, uid, spec, cast)
      })
  }

  private playVisual(
    session: SessionPort,
    uid: string,
    effect: SkillEffect,
    cast: SkillCast,
  ): void {
    if (this.prefs.get().muted) return
    void this.visuals
      .load(`${uid}:${cast.s}`, () => this.fetch(session, uid, cast.s, 'visual'))
      .then((visual) => {
        if (!visual || !this.sameSession(session) || this.prefs.get().muted) return
        const elapsed = Math.max(0, session.presence.now() - cast.t)
        if (elapsed >= FX_RUNTIME.endGraceMs + SKILL_LIMITS.phaseMs + effect.castMs) return
        this.viewer.playSkill({ ...effect, ...visual }, cast, {
          reduced: this.prefs.get().reduceFlashing,
          skipMs: elapsed,
        })
      })
  }

  private scheduleHits(uid: string, spec: SkillEffect, cast: SkillCast, elapsed: number): void {
    const arena = this.arena
    if (!arena) return
    let statusPending = spec.status.type !== 'none'
    for (let tick = 0; tick < spec.hits; tick += 1) {
      const timer = setTimeout(
        () => {
          this.timers.delete(timer)
          if (arena.skillTick(uid, spec, cast, statusPending)) statusPending = false
        },
        Math.max(0, spec.castMs + tick * spec.tickMs - elapsed),
      )
      this.timers.add(timer)
    }
  }

  private fetch(
    session: SessionPort,
    uid: string,
    revision: number,
    part: 'effect' | 'visual',
  ): Promise<unknown> {
    const { promise, resolve } = Promise.withResolvers<unknown>()
    const cancel = () => resolve(null)
    this.pendingFetches.add(cancel)
    const timer = setTimeout(cancel, SKILL_FEED.fetchTimeoutMs)
    void session.presence.readSkillPart(uid, revision, part).then(resolve, cancel)
    return promise.finally(() => {
      this.pendingFetches.delete(cancel)
      clearTimeout(timer)
    })
  }
}

export { SkillCastFeed }

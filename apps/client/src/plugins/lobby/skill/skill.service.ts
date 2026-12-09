import { SERVER_TIME, type Dispose, type KernelContext, type SessionPort } from '@/kernel/sdk.ts'
import { SKILL_LIMITS } from '@/shared/lobby/skill/skill.constants.ts'
import type { SkillDoc, SkillSpec } from '@/shared/lobby/skill/skill.types.ts'
import { skillParts, storedSkill } from '@/shared/lobby/skill/skill-spec.dto.ts'
import type { FxPrefs } from '@/plugins/lobby/fx/fx-prefs.service.ts'
import type { SkillArena, SkillViewer } from '@/plugins/lobby/types.ts'

type CastResult = 'cast' | 'none' | 'cooldown' | 'closed'

class SkillService {
  private readonly stops: Dispose[]
  private readonly listeners = new Set<() => void>()
  private stopSession: Dispose = () => {}
  private session: SessionPort | null = null
  private doc: SkillDoc | null = null
  private lastOwnCastAt = Number.NEGATIVE_INFINITY

  constructor(
    private readonly ctx: Pick<KernelContext, 'session'>,
    private readonly viewer: SkillViewer,
    private readonly prefs: FxPrefs,
    private readonly arena: SkillArena | null = null,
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

  castReadyInMs(): number {
    const session = this.session
    if (!this.doc || !session) return 0
    return Math.max(0, this.lastOwnCastAt + this.doc.spec.cooldownMs - session.presence.now())
  }

  async save(spec: SkillSpec): Promise<void> {
    const session = this.session
    if (!session) throw new Error('Not signed in.')
    await session.data.set(
      { collection: 'skills', id: session.me.uid },
      {
        revision: (this.doc?.revision ?? 0) + 1,
        generatedAt: SERVER_TIME,
        spec: storedSkill(spec),
      },
    )
  }

  castMine(angleDeg: number): CastResult {
    const session = this.session
    const doc = this.doc
    const at = this.viewer.selfPosition()
    if (!session || !doc || !at) return 'none'
    const now = session.presence.now()
    if (now - this.lastOwnCastAt < doc.spec.cooldownMs) return 'cooldown'
    const cast = { ...at, a: angleDeg }
    if (
      !session.presence.castSkill({
        ...cast,
        s: doc.revision,
        cooldownMs: doc.spec.cooldownMs,
        ...skillParts(doc.spec),
      })
    )
      return 'closed'
    this.lastOwnCastAt = now
    this.viewer.playSkill(doc.spec, cast, { reduced: this.prefs.get().reduceFlashing, skipMs: 0 })
    this.arena?.applySelfStatus(doc.spec)
    return 'cast'
  }

  dispose(): void {
    this.stops.forEach((stop) => stop())
    this.stopSession()
  }

  private follow(session: SessionPort | null): void {
    if (session?.data === this.session?.data && session?.me.uid === this.session?.me.uid) {
      this.session = session
      return
    }
    this.stopSession()
    this.session = session
    this.doc = null
    this.lastOwnCastAt = Number.NEGATIVE_INFINITY
    this.emit()
    this.stopSession = session
      ? session.data.watchDoc(
          { collection: 'skills', id: session.me.uid },
          (doc) => {
            this.doc = doc
            this.emit()
          },
          (error) => console.warn('Skill watch failed', error),
        )
      : () => {}
  }

  private emit(): void {
    this.listeners.forEach((listener) => listener())
  }
}

export { SkillService }
export type { CastResult }

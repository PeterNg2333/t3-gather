import type { Dispose, KernelContext, KernelEvents } from '@/kernel/sdk.ts'
import { powerOf, rarityOf } from '@/shared/lobby/skill/skill-budget.helper.ts'
import { parseEffectSpec, payloadFits } from '@/shared/lobby/fx/fx-spec.dto.ts'
import { parseSkillSpec } from '@/shared/lobby/skill/skill-spec.dto.ts'
import { checkCast, type EffectQuota } from '@/shared/lobby/fx/fx-quota.helper.ts'
import { FX_RUNTIME } from '@/shared/lobby/fx/fx.constants.ts'
import type { EffectSpec } from '@/shared/lobby/fx/fx.types.ts'
import type { SkillSpec } from '@/shared/lobby/skill/skill.types.ts'
import type { FxPreview, GenerateError } from '@/shared/types.ts'
import type { SkillService } from '@/plugins/lobby/skill/skill.service.ts'

type Reply = KernelEvents['generate:reply']

interface FxPlayer {
  playEffect(spec: EffectSpec, options?: { reduced?: boolean }): boolean
  previewSkill(spec: SkillSpec, options: { reduced: boolean; skipMs: number }): boolean
  selfPosition(): { x: number; y: number } | null
}

interface FxPrefsReader {
  get(): { reduceFlashing: boolean }
}

const ERROR_COPY: Readonly<Record<GenerateError, string>> = {
  NOT_CONFIGURED:
    'Effect generation is not set up on this computer. Set GATHER_T3_GEN_PROJECT in the helper settings, restart the helper, and try again. Your text is kept.',
  HELPER_OUTDATED: 'The local helper is out of date. Pull the latest code and restart it.',
  BUSY: 'Your T3 is already generating one effect. Wait for it to finish.',
  T3_UNAVAILABLE: 'The helper could not reach T3. Check that T3 is running, then retry.',
  T3_NEEDS_INPUT:
    'T3 is waiting for your answer in the generation project. Open T3, answer, then retry.',
  T3_INCOMPLETE: 'T3 did not finish the reply. Check the generation project in T3, then retry.',
  INVALID_REPLY:
    'T3 replied, but not with a usable effect. Try rewording, or check the generation project in T3.',
  TIMEOUT: 'T3 took too long. It may still be running in T3. Retry when it is done.',
  CANCELLED: 'Cancelled. A T3 run that already started may finish in T3.',
  LINK_LOST:
    'Lost the link to T3 while generating. Nothing was played. Check Link to T3 and retry.',
}

const COOLDOWN_COPY = {
  cooldown: 'Effects have a 60 second cooldown. Wait for the timer, then try again.',
  daily: 'Daily effect limit reached. It resets at 00:00 UTC.',
} as const

const SKILL_COOLDOWN_COPY = 'Your next skill is not ready yet. Wait for the timer, then try again.'
const SKILL_SAVE_REJECTED =
  'A skill was saved a moment ago, maybe in another tab. Wait for the timer, then try again.'
const SKILL_SAVE_FAILED = 'The skill could not be saved. Check your connection and try again.'
const SKILL_SAVED = 'Saved. Press 4 in the lobby to cast it for your teammates.'
const SKILL_DISCARDED = 'Discarded. Your skill and your cooldown did not change.'

const SEND_FAILED = 'T3 could not produce a usable effect. Try rewording and retry.'
const SHARE_FAILED =
  'Your effect played for you, but it could not be shared. You may have reached the effect limit.'
const HIDDEN_LOBBY = 'Effects can only play while the lobby is visible.'

interface Run {
  id: string
  requestId: string
  command: KernelEvents['fx:command']
  round: number
  skill?: SkillSpec
}

class FxCommandService {
  private readonly stops: Dispose[]
  private readonly waiters = new Map<string, (reply: Reply | null) => void>()
  private current: Run | null = null
  private uid: string | null
  private presence: unknown = null
  private quota: EffectQuota | null = null
  private stopQuota: Dispose = () => {}
  private tick: ReturnType<typeof setTimeout> | null = null

  constructor(
    private readonly ctx: Pick<KernelContext, 'events' | 'session'>,
    private readonly player: FxPlayer,
    private readonly prefs: FxPrefsReader = { get: () => ({ reduceFlashing: false }) },
    private readonly skills: Pick<SkillService, 'readyInMs' | 'save' | 'subscribe'> | null = null,
  ) {
    this.uid = ctx.session.get()?.me.uid ?? null
    this.watchQuota()
    this.stops = [
      ctx.events.on('fx:cooldowns-request', () => this.announce()),
      ctx.events.on('fx:command', (command) => {
        void this.execute(command)
      }),
      ctx.events.on('fx:command-cancel', ({ id }) => {
        if (this.current?.id === id) this.cancel()
      }),
      ctx.events.on('fx:command-decision', (decision) => {
        if (this.current?.id === decision.id) void this.decide(this.current, decision.decision)
      }),
      ...(skills ? [skills.subscribe(() => this.announce())] : []),
      ctx.events.on('generate:reply', (reply) => this.waiters.get(reply.id)?.(reply)),
      ctx.session.subscribe((session) => {
        const uid = session?.me.uid ?? null
        if (uid !== this.uid) {
          this.cancel()
          this.uid = uid
        }
        if (ctx.session.get()?.presence !== this.presence) this.watchQuota()
      }),
    ]
  }

  private watchQuota(): void {
    this.stopQuota()
    this.stopQuota = () => {}
    this.quota = null
    const session = this.ctx.session.get()
    this.presence = session?.presence ?? null
    this.announce()
    if (!session) return
    this.stopQuota = session.presence.watchEffectQuota((quota) => {
      this.quota = quota
      this.announce()
    })
  }

  private now(): number {
    return this.ctx.session.get()?.presence.now() ?? Date.now()
  }

  private announce(): void {
    if (this.tick) clearTimeout(this.tick)
    this.tick = null
    const check = checkCast(this.quota, this.now())
    const effectWait = check.ok ? 0 : Math.max(0, check.retryAtMs - this.now())
    const skillWait = this.skills?.readyInMs() ?? 0
    this.ctx.events.emit('fx:cooldowns', {
      effect: check.ok ? null : { reason: check.reason, readyInMs: effectWait },
      skill: skillWait > 0 ? { readyInMs: skillWait } : null,
    })
    const next = Math.min(...[effectWait, skillWait].filter((wait) => wait > 0))
    if (Number.isFinite(next)) this.tick = setTimeout(() => this.announce(), next + 50)
  }

  private status(
    id: string,
    phase: KernelEvents['fx:command-status']['phase'],
    message?: string,
    preview?: FxPreview,
  ) {
    this.ctx.events.emit('fx:command-status', {
      id,
      phase,
      ...(message ? { message } : {}),
      ...(preview ? { preview } : {}),
    })
  }

  private wait(requestId: string): Promise<Reply | null> {
    return new Promise((resolve) => {
      this.waiters.set(requestId, resolve)
    })
  }

  private cancel(): void {
    const run = this.current
    if (!run) return
    this.current = null
    this.ctx.events.emit('generate:cancel', { id: run.requestId })
    this.waiters.get(run.requestId)?.(null)
  }

  private async execute(command: KernelEvents['fx:command']): Promise<void> {
    if (this.current || !this.uid) {
      return this.status(command.id, 'error', ERROR_COPY.BUSY)
    }
    if (command.kind === 'skill') {
      if (!this.skills) return this.status(command.id, 'error', SEND_FAILED)
      if (this.skills.readyInMs() > 0) {
        this.announce()
        return this.status(command.id, 'error', SKILL_COOLDOWN_COPY)
      }
    } else {
      const gate = checkCast(this.quota, this.now())
      if (!gate.ok) {
        this.announce()
        return this.status(command.id, 'error', COOLDOWN_COPY[gate.reason])
      }
    }
    const run: Run = { id: command.id, requestId: command.id, command, round: 0 }
    this.current = run
    await this.generate(run)
  }

  private async generate(run: Run): Promise<void> {
    const { command } = run
    this.status(command.id, 'generating')
    const base = run.round === 0 ? command.id : `${command.id}-r${run.round}`
    let hints: string[] | undefined
    for (const attempt of [1, 2] as const) {
      run.requestId = attempt === 1 ? base : `${base}-2`
      const pending = this.wait(run.requestId)
      this.ctx.events.emit('generate:request', {
        id: run.requestId,
        kind: command.kind,
        prompt: command.prompt,
        attempt,
        ...(hints ? { repairHints: hints } : {}),
      })
      const reply = await pending
      this.waiters.delete(run.requestId)
      if (this.current !== run) return
      if (!reply) break
      if (reply.error) return this.finish(run, 'error', ERROR_COPY[reply.error])
      if (!payloadFits(reply.payload)) {
        hints = ['root: too big']
      } else if (command.kind === 'skill') {
        const parsed = parseSkillSpec(reply.payload)
        if (parsed.ok) return this.preview(run, parsed.spec, parsed.adjusted)
        hints = parsed.hints
      } else {
        const parsed = parseEffectSpec(reply.payload)
        if (parsed.ok) return this.play(run, parsed.spec)
        hints = parsed.hints
      }
      if (attempt === 1) this.status(command.id, 'retrying')
    }
    if (this.current === run) this.finish(run, 'error', SEND_FAILED)
  }

  private preview(run: Run, spec: SkillSpec, adjusted: boolean): void {
    if (!this.player.previewSkill(spec, { reduced: this.prefs.get().reduceFlashing, skipMs: 0 })) {
      return this.finish(run, 'error', HIDDEN_LOBBY)
    }
    run.skill = spec
    const seconds = Math.round(spec.cooldownMs / 100) / 10
    const summary = `${spec.skillKind} · ${spec.element} · ${spec.shape} · ${spec.damage} damage x ${spec.hits} · cooldown ${seconds} s · power ${Math.round(powerOf(spec))}`
    this.status(run.id, 'preview', undefined, {
      name: spec.name,
      flavor: spec.flavor,
      rarity: rarityOf(spec),
      adjusted,
      summary,
    })
  }

  private async decide(run: Run, decision: 'save' | 'reroll' | 'discard'): Promise<void> {
    if (!run.skill) return
    if (decision === 'discard') {
      run.skill = undefined
      return this.finish(run, 'done', SKILL_DISCARDED)
    }
    if (decision === 'reroll') {
      run.skill = undefined
      run.round += 1
      return this.generate(run)
    }
    const spec = run.skill
    run.skill = undefined
    this.status(run.id, 'saving')
    try {
      await this.skills!.save(spec)
      if (this.current === run) this.finish(run, 'done', SKILL_SAVED)
    } catch (error) {
      const denied = /permission|denied/i.test(
        `${(error as { code?: string })?.code} ${String(error)}`,
      )
      if (this.current === run)
        this.finish(run, 'error', denied ? SKILL_SAVE_REJECTED : SKILL_SAVE_FAILED)
    }
  }

  private play(run: Run, spec: EffectSpec): void {
    const at = this.player.selfPosition()
    const reduced = this.prefs.get().reduceFlashing
    if (!at || !this.player.playEffect(spec, { reduced })) {
      return this.finish(run, 'error', HIDDEN_LOBBY)
    }
    const seconds = Math.round(spec.durationMs / 100) / 10
    const presence = this.ctx.session.get()?.presence
    if (!presence) return this.finish(run, 'done', `'${spec.name}' is playing (${seconds} s).`)
    presence
      .publishEffect(
        { spec, x: at.x, y: at.y, clearAfterMs: spec.durationMs + FX_RUNTIME.endGraceMs },
        this.quota,
      )
      .then((shared) => {
        if (this.current !== run) return
        const note = shared
          ? `'${spec.name}' is playing for everyone (${seconds} s).`
          : `'${spec.name}' is playing (${seconds} s). Only you can see it now.`
        this.finish(run, 'done', note)
      })
      .catch(() => {
        if (this.current === run) this.finish(run, 'error', SHARE_FAILED)
      })
  }

  private finish(run: Run, phase: 'done' | 'error', message: string): void {
    if (this.current === run) this.current = null
    this.status(run.id, phase, message)
  }

  dispose(): void {
    this.stops.forEach((stop) => stop())
    this.stopQuota()
    if (this.tick) clearTimeout(this.tick)
    this.cancel()
  }
}

export { FxCommandService }

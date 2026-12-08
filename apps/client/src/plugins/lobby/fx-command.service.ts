import type { Dispose, KernelContext, KernelEvents } from '@/kernel/sdk.ts'
import { parseEffectSpec, payloadFits, type EffectParse } from '@/shared/lobby/fx-spec.dto.ts'
import { checkCast, type EffectQuota } from '@/shared/lobby/fx-quota.helper.ts'
import type { EffectSpec } from '@/shared/lobby/fx.types.ts'
import type { GenerateError } from '@/shared/types.ts'

type Reply = KernelEvents['generate:reply']

interface FxPlayer {
  playEffect(spec: EffectSpec, options?: { reduced?: boolean }): boolean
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

const SEND_FAILED = 'T3 could not produce a usable effect. Try rewording and retry.'
const SHARE_FAILED =
  'Your effect played for you, but it could not be shared. You may have reached the effect limit.'
const HIDDEN_LOBBY = 'Effects can only play while the lobby is visible.'

class FxCommandService {
  private readonly stops: Dispose[]
  private readonly waiters = new Map<string, (reply: Reply | null) => void>()
  private current: { id: string; requestId: string } | null = null
  private uid: string | null
  private quota: EffectQuota | null = null
  private stopQuota: Dispose = () => {}
  private tick: ReturnType<typeof setTimeout> | null = null

  constructor(
    private readonly ctx: Pick<KernelContext, 'events' | 'session'>,
    private readonly player: FxPlayer,
    private readonly prefs: FxPrefsReader = { get: () => ({ reduceFlashing: false }) },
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
      ctx.events.on('generate:reply', (reply) => this.waiters.get(reply.id)?.(reply)),
      ctx.session.subscribe((session) => {
        const uid = session?.me.uid ?? null
        if (uid !== this.uid) {
          this.cancel()
          this.uid = uid
        }
        this.watchQuota()
      }),
    ]
  }

  private watchQuota(): void {
    this.stopQuota()
    this.stopQuota = () => {}
    this.quota = null
    const session = this.ctx.session.get()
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
    if (check.ok) return void this.ctx.events.emit('fx:cooldowns', { effect: null })
    const readyInMs = Math.max(0, check.retryAtMs - this.now())
    this.ctx.events.emit('fx:cooldowns', { effect: { reason: check.reason, readyInMs } })
    this.tick = setTimeout(() => this.announce(), readyInMs + 50)
  }

  private status(id: string, phase: KernelEvents['fx:command-status']['phase'], message?: string) {
    this.ctx.events.emit('fx:command-status', { id, phase, ...(message ? { message } : {}) })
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
    const gate = checkCast(this.quota, this.now())
    if (!gate.ok) {
      this.announce()
      return this.status(command.id, 'error', COOLDOWN_COPY[gate.reason])
    }
    const run = { id: command.id, requestId: command.id }
    this.current = run
    this.status(command.id, 'generating')
    let hints: string[] | undefined
    for (const attempt of [1, 2] as const) {
      run.requestId = attempt === 1 ? command.id : `${command.id}-2`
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
      const parsed = this.check(reply.payload)
      if (parsed.ok) return this.play(run, parsed.spec)
      hints = parsed.hints
      if (attempt === 1) this.status(command.id, 'retrying')
    }
    if (this.current === run) this.finish(run, 'error', SEND_FAILED)
  }

  private check(payload: unknown): EffectParse {
    if (!payloadFits(payload)) return { ok: false, hints: ['root: too big'] }
    return parseEffectSpec(payload)
  }

  private play(run: { id: string }, spec: EffectSpec): void {
    const at = this.player.selfPosition()
    const reduced = this.prefs.get().reduceFlashing
    if (!at || !this.player.playEffect(spec, { reduced })) {
      return this.finish(run, 'error', HIDDEN_LOBBY)
    }
    const seconds = Math.round(spec.durationMs / 100) / 10
    const presence = this.ctx.session.get()?.presence
    if (!presence) return this.finish(run, 'done', `'${spec.name}' is playing (${seconds} s).`)
    presence
      .publishEffect({ spec, x: at.x, y: at.y }, this.quota)
      .then((shared) => {
        const note = shared
          ? `'${spec.name}' is playing for everyone (${seconds} s).`
          : `'${spec.name}' is playing (${seconds} s). Only you can see it now.`
        this.finish(run, 'done', note)
      })
      .catch(() => this.finish(run, 'error', SHARE_FAILED))
  }

  private finish(run: { id: string }, phase: 'done' | 'error', message: string): void {
    this.current = null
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

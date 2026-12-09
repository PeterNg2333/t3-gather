import type { Dispose, KernelContext, KernelEvents } from '@/kernel/sdk.ts'
import type { GenerateError } from '@/shared/types.ts'
import { payloadFits } from '@/shared/lobby/fx/fx-spec.dto.ts'
import { FX_TIMING } from '@/shared/lobby/fx/fx.constants.ts'
import { T3_LINK_CONFIG } from './constants.ts'

type GenerateRequest = KernelEvents['generate:request']

const HELPER_CODES: Readonly<Record<string, GenerateError>> = {
  NOT_CONFIGURED: 'NOT_CONFIGURED',
  BUSY: 'BUSY',
  T3_NEEDS_INPUT: 'T3_NEEDS_INPUT',
  T3_UNAVAILABLE: 'T3_UNAVAILABLE',
  T3_INCOMPLETE: 'T3_INCOMPLETE',
  INVALID_REPLY: 'INVALID_REPLY',
  CANCELLED: 'CANCELLED',
}

const OUTDATED_STATUSES: readonly number[] = [403, 404, 405]

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

class GenerationFailure extends Error {
  constructor(readonly code: GenerateError) {
    super(code)
  }
}

class GenerationService {
  private readonly pending = new Map<string, AbortController>()
  private readonly reasons = new Map<string, GenerateError>()
  private readonly stops: Dispose[]
  private uid: string | null

  constructor(
    private readonly ctx: Pick<KernelContext, 'events' | 'session'>,
    private readonly fetcher: typeof fetch = globalThis.fetch.bind(globalThis),
  ) {
    this.uid = ctx.session.get()?.me.uid ?? null
    this.stops = [
      ctx.events.on('generate:request', (request) => {
        void this.ask(request)
      }),
      ctx.events.on('generate:cancel', ({ id }) => this.abort(id, 'CANCELLED')),
      ctx.events.on('t3:link-status', ({ ready }) => {
        if (!ready) this.pending.forEach((_, id) => this.abort(id, 'LINK_LOST'))
      }),
      ctx.session.subscribe((session) => {
        const uid = session?.me.uid ?? null
        if (uid !== this.uid) {
          this.pending.forEach((_, id) => this.abort(id, 'CANCELLED'))
          this.uid = uid
        }
      }),
    ]
  }

  private abort(id: string, reason: GenerateError): void {
    const controller = this.pending.get(id)
    if (!controller) return
    this.reasons.set(id, reason)
    controller.abort()
  }

  private async ask(request: GenerateRequest): Promise<void> {
    if (!this.uid || this.pending.has(request.id)) return
    const controller = new AbortController()
    this.pending.set(request.id, controller)
    const timer = setTimeout(() => this.abort(request.id, 'TIMEOUT'), FX_TIMING.attemptTimeoutMs)
    try {
      const response = await this.fetcher(`${T3_LINK_CONFIG.helperOrigin}/gen/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: request.id,
          kind: request.kind,
          prompt: request.prompt,
          attempt: request.attempt,
          ...(request.repairHints ? { repairHints: request.repairHints } : {}),
        }),
        signal: controller.signal,
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
      })
      const payload = await this.readReply(response, request)
      const reason = this.reasons.get(request.id)
      if (reason) this.fail(request, reason)
      else this.ctx.events.emit('generate:reply', { id: request.id, kind: request.kind, payload })
    } catch (error) {
      this.fail(
        request,
        this.reasons.get(request.id) ??
          (error instanceof GenerationFailure ? error.code : 'LINK_LOST'),
      )
    } finally {
      clearTimeout(timer)
      this.pending.delete(request.id)
      this.reasons.delete(request.id)
    }
  }

  private async readReply(response: Response, request: GenerateRequest): Promise<unknown> {
    if (OUTDATED_STATUSES.includes(response.status)) throw new GenerationFailure('HELPER_OUTDATED')
    let body: unknown
    try {
      body = await response.json()
    } catch {
      throw new GenerationFailure(response.ok ? 'INVALID_REPLY' : 'T3_UNAVAILABLE')
    }
    if (!response.ok) {
      const code = isPlainObject(body) ? String(body.error) : ''
      throw new GenerationFailure(HELPER_CODES[code] ?? 'T3_UNAVAILABLE')
    }
    if (
      !isPlainObject(body) ||
      body.id !== request.id ||
      body.kind !== request.kind ||
      !isPlainObject(body.payload) ||
      !payloadFits(body.payload)
    )
      throw new GenerationFailure('INVALID_REPLY')
    return body.payload
  }

  private fail(request: GenerateRequest, error: GenerateError): void {
    this.ctx.events.emit('generate:reply', { id: request.id, kind: request.kind, error })
  }

  dispose(): void {
    this.stops.forEach((stop) => stop())
    this.pending.forEach((_, id) => this.abort(id, 'CANCELLED'))
  }
}

export { GenerationService }

import type { Dispose, KernelContext, KernelEvents } from '@/kernel/sdk.ts'
import { T3_LINK_CONFIG } from './constants.ts'

const ERROR_MESSAGES: Record<string, string> = {
  NOT_CONFIGURED: 'This assistant is not configured on this computer. Open Link to T3 for setup.',
  BUSY: 'This assistant is answering another question. Try again when it finishes.',
  T3_INCOMPLETE:
    'T3 has not returned a completed answer. Check the conversation in T3 before retrying.',
  CANCELLED: 'Request cancelled.',
  ACP_INCOMPLETE: 'The agent did not finish its answer. Check the agent on this computer.',
}

class QuestionService {
  private readonly pending = new Map<string, AbortController>()
  private readonly stops: Dispose[]
  private uid: string | null
  constructor(
    private readonly ctx: Pick<KernelContext, 'events' | 'session'>,
    private readonly fetcher: typeof fetch = globalThis.fetch.bind(globalThis),
  ) {
    this.uid = ctx.session.get()?.me.uid ?? null
    this.stops = [
      ctx.events.on('assistant:request', (request) => {
        void this.ask(request)
      }),
      ctx.events.on('assistant:cancel', ({ id }) => this.pending.get(id)?.abort()),
      ctx.session.subscribe((session) => {
        const uid = session?.me.uid ?? null
        if (uid !== this.uid) {
          this.cancel()
          this.uid = uid
        }
      }),
    ]
  }

  private async ask(request: KernelEvents['assistant:request']): Promise<void> {
    if (!this.uid || this.pending.has(request.id)) return
    const uid = this.uid
    const controller = new AbortController()
    this.pending.set(request.id, controller)
    const timer = setTimeout(() => controller.abort(), 125000)
    try {
      const response = await this.fetcher(`${T3_LINK_CONFIG.helperOrigin}/qa/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
        signal: controller.signal,
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
      })
      const text = await this.readReply(response, request)
      if (this.uid === uid && !controller.signal.aborted)
        this.ctx.events.emit('assistant:result', {
          id: request.id,
          target: request.target,
          text,
        })
    } catch (error) {
      if (this.uid === uid)
        this.ctx.events.emit('assistant:result', {
          id: request.id,
          target: request.target,
          error: controller.signal.aborted
            ? 'Request cancelled or timed out. Check T3 before sending again.'
            : error instanceof Error
              ? error.message
              : 'Assistant unavailable.',
        })
    } finally {
      clearTimeout(timer)
      this.pending.delete(request.id)
    }
  }
  private async readReply(
    response: Response,
    request: KernelEvents['assistant:request'],
  ): Promise<string> {
    const body: unknown = await response.json()
    if (typeof body !== 'object' || !body) throw new Error('Invalid assistant response.')
    const result = body as Record<string, unknown>
    if (!response.ok)
      throw new Error(
        ERROR_MESSAGES[String(result.error)] ??
          'The local helper or assistant is unavailable. Check Link to T3 and the assistant on this computer.',
      )
    if (
      result.id !== request.id ||
      result.target !== request.target ||
      typeof result.text !== 'string' ||
      !result.text.trim() ||
      result.text.length > 64000
    )
      throw new Error('The assistant response did not match this question.')
    return result.text
  }

  private cancel(): void {
    this.pending.forEach((controller) => controller.abort())
    this.pending.clear()
  }
  dispose(): void {
    this.stops.forEach((stop) => stop())
    this.cancel()
  }
}

export { QuestionService }

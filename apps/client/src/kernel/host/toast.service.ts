import type { EventBusContract, ToastOptions } from '@/kernel/types.ts'
import { clamp } from '@/shared/helpers/index.ts'
import type { KernelEvents } from '@/shared/types.ts'

const TOAST_CONFIG = {
  maxLength: 200,
  defaultDurationMs: 4000,
  minDurationMs: 1000,
  maxDurationMs: 10_000,
  rateLimitCount: 3,
  rateLimitWindowMs: 5000,
} as const

class ToastService {
  private readonly events: EventBusContract<KernelEvents>
  private readonly timestampsBySource = new Map<string, number[]>()

  constructor(events: EventBusContract<KernelEvents>) {
    this.events = events
  }

  send(source: string, message: string, options: ToastOptions = {}): void {
    const now = Date.now()
    if (!this.tryConsumeQuota(source, now)) {
      console.warn(`[pluginHost] dropped a toast from "${source}" (rate limit)`)
      return
    }

    const tone = options.tone ?? 'info'
    const durationMs = this.normalizeDuration(options.durationMs)
    const normalizedMessage = this.truncateMessage(message)

    this.events.emit('ui:toast', {
      message: normalizedMessage,
      tone,
      durationMs,
      source,
    })
  }

  private tryConsumeQuota(source: string, now: number): boolean {
    const previousTimestamps = this.timestampsBySource.get(source) ?? []
    const activeWindowTimestamps = previousTimestamps.filter(
      (timestamp) => now - timestamp < TOAST_CONFIG.rateLimitWindowMs,
    )

    if (activeWindowTimestamps.length >= TOAST_CONFIG.rateLimitCount) {
      this.timestampsBySource.set(source, activeWindowTimestamps)
      return false
    }

    this.timestampsBySource.set(source, [...activeWindowTimestamps, now])
    return true
  }

  private truncateMessage(message: string): string {
    if (message.length <= TOAST_CONFIG.maxLength) {
      return message
    }
    return `${message.slice(0, TOAST_CONFIG.maxLength - 1)}…`
  }

  private normalizeDuration(durationMs?: number): number {
    const requestedDuration = durationMs ?? TOAST_CONFIG.defaultDurationMs
    return clamp(requestedDuration, TOAST_CONFIG.minDurationMs, TOAST_CONFIG.maxDurationMs)
  }
}

export { ToastService }

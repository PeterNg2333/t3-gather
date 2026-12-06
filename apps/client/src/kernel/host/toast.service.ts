import {
  TOAST_DEFAULT_DURATION_MS,
  TOAST_MAX_DURATION_MS,
  TOAST_MAX_LENGTH,
  TOAST_MIN_DURATION_MS,
  TOAST_RATE_LIMIT_COUNT,
  TOAST_RATE_LIMIT_WINDOW_MS,
} from '@/kernel/constants.ts'
import type { EventBusContract, ToastOptions } from '@/kernel/types.ts'
import { clamp } from '@/shared/helpers/index.ts'
import type { KernelEvents } from '@/shared/types.ts'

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
      (timestamp) => now - timestamp < TOAST_RATE_LIMIT_WINDOW_MS,
    )

    if (activeWindowTimestamps.length >= TOAST_RATE_LIMIT_COUNT) {
      this.timestampsBySource.set(source, activeWindowTimestamps)
      return false
    }

    this.timestampsBySource.set(source, [...activeWindowTimestamps, now])
    return true
  }

  private truncateMessage(message: string): string {
    if (message.length <= TOAST_MAX_LENGTH) {
      return message
    }
    return `${message.slice(0, TOAST_MAX_LENGTH - 1)}…`
  }

  private normalizeDuration(durationMs?: number): number {
    const requestedDuration = durationMs ?? TOAST_DEFAULT_DURATION_MS
    return clamp(requestedDuration, TOAST_MIN_DURATION_MS, TOAST_MAX_DURATION_MS)
  }
}

export { ToastService }

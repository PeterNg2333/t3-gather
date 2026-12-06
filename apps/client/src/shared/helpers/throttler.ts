interface Throttled<TArgs extends unknown[]> {
  call(...args: TArgs): void
  callNow(...args: TArgs): void
  cancel(): void
}

class Throttler<TArgs extends unknown[]> implements Throttled<TArgs> {
  private readonly callback: (...args: TArgs) => void
  private readonly intervalMs: number
  private lastExecutedAt = -Infinity
  private pendingTimer: ReturnType<typeof setTimeout> | undefined
  private pendingArgs: TArgs | undefined

  constructor(callback: (...args: TArgs) => void, intervalMs: number) {
    this.callback = callback
    this.intervalMs = intervalMs
  }

  call(...args: TArgs): void {
    const remainingMs = this.lastExecutedAt + this.intervalMs - Date.now()
    const canRunImmediately = remainingMs <= 0 && this.pendingTimer === undefined

    if (canRunImmediately) {
      this.execute(args)
      return
    }

    this.pendingArgs = args
    if (this.pendingTimer === undefined) {
      this.scheduleTrailingRun(Math.max(remainingMs, 0))
    }
  }

  callNow(...args: TArgs): void {
    this.cancel()
    this.execute(args)
  }

  cancel(): void {
    if (this.pendingTimer !== undefined) {
      clearTimeout(this.pendingTimer)
      this.pendingTimer = undefined
    }
    this.pendingArgs = undefined
  }

  private execute(args: TArgs): void {
    this.lastExecutedAt = Date.now()
    this.pendingArgs = undefined
    this.callback(...args)
  }

  private scheduleTrailingRun(delayMs: number): void {
    this.pendingTimer = setTimeout(() => {
      this.pendingTimer = undefined
      if (this.pendingArgs !== undefined) {
        this.execute(this.pendingArgs)
      }
    }, delayMs)
  }
}

export { Throttler }
export type { Throttled }

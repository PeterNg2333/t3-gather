type Priority = 'self' | 'visible' | 'gallery'

interface Job<TValue> {
  key: string
  priority: Priority
  run(): Promise<TValue | null>
  resolve(value: TValue | null): void
  promise: Promise<TValue | null>
  timedOut: boolean
  timer: ReturnType<typeof setTimeout>
}

class PersonalLoadQueue<TValue> {
  private readonly pending: Job<TValue>[] = []
  private readonly jobs = new Map<string, Job<TValue>>()
  private active = 0
  private lastServed: 'self' | 'visible' = 'visible'

  constructor(
    private readonly slots = 2,
    private readonly timeoutMs = 15_000,
  ) {}

  load(key: string, priority: Priority, run: () => Promise<TValue | null>): Promise<TValue | null> {
    const existing = this.jobs.get(key)
    if (existing) {
      if (priority === 'self' || (priority === 'visible' && existing.priority === 'gallery'))
        existing.priority = priority
      return existing.promise
    }
    let resolveResult: (value: TValue | null) => void = () => {}
    const promise = new Promise<TValue | null>((resolve) => {
      resolveResult = resolve
    })
    const job: Job<TValue> = {
      key,
      priority,
      run,
      resolve: resolveResult,
      promise,
      timedOut: false,
      timer: setTimeout(() => {
        job.timedOut = true
        job.resolve(null)
        if (this.pending.includes(job)) {
          this.pending.splice(this.pending.indexOf(job), 1)
          this.jobs.delete(job.key)
        }
      }, this.timeoutMs),
    }
    this.jobs.set(key, job)
    this.pending.push(job)
    this.pump()
    return promise
  }

  private pump(): void {
    while (this.active < this.slots && this.pending.length) {
      const self = this.pending.findIndex((job) => job.priority === 'self')
      const visible = this.pending.findIndex((job) => job.priority === 'visible')
      const gallery = this.pending.findIndex((job) => job.priority === 'gallery')
      const index =
        self < 0
          ? visible < 0
            ? gallery
            : visible
          : visible < 0
            ? self
            : this.lastServed === 'self'
              ? visible
              : self
      const [job] = this.pending.splice(index, 1)
      if (job.priority !== 'gallery') this.lastServed = job.priority
      this.active += 1
      void this.execute(job)
    }
  }

  private async execute(job: Job<TValue>): Promise<void> {
    let result: TValue | null = null
    try {
      for (let attempt = 0; attempt < 3 && !job.timedOut; attempt += 1) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) break
        try {
          result = await job.run()
          break
        } catch {
          if (attempt >= 2 || job.timedOut) break
          await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 200 : 500))
        }
      }
    } finally {
      clearTimeout(job.timer)
      if (!job.timedOut) job.resolve(result)
      this.jobs.delete(job.key)
      this.active -= 1
      this.pump()
    }
  }
}

export { PersonalLoadQueue }
export type { Priority }

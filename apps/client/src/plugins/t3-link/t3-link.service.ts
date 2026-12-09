import { createStore } from 'zustand/vanilla'
import type { Dispose, Readable } from '@/kernel/sdk.ts'
import { readActivity } from './activity.helper.ts'
import { T3_LINK_CONFIG } from './constants.ts'
import type { LinkOptions, LinkSnapshot, LinkStatus } from './types.ts'

class T3LinkService implements Readable<LinkSnapshot> {
  private readonly store = createStore<LinkSnapshot>()(() => ({
    enabled: false,
    status: 'off',
    at: null,
  }))
  private readonly stopSession: Dispose
  private uid: string | null = null
  private interval: ReturnType<typeof setInterval> | undefined
  private staleTimer: ReturnType<typeof setTimeout> | undefined
  private request: AbortController | null = null
  private sequence = 0
  private readonly fetch: typeof fetch
  private readonly now: () => number
  private readonly storage: LinkOptions['storage']

  constructor(private readonly options: LinkOptions) {
    this.fetch = options.fetch ?? globalThis.fetch.bind(globalThis)
    this.now = options.now ?? Date.now
    this.storage =
      options.storage ?? (typeof localStorage === 'undefined' ? undefined : localStorage)
    this.stopSession = options.session.subscribe((session) => this.follow(session?.me.uid ?? null))
    this.follow(options.session.get()?.me.uid ?? null)
  }

  readonly get = (): LinkSnapshot => this.store.getState()
  readonly subscribe = (listener: (value: LinkSnapshot) => void): Dispose =>
    this.store.subscribe(listener)

  refresh = (): void => {
    if (this.get().enabled) void this.poll()
  }

  connect = (): void => {
    if (!this.uid) return
    this.savePreference(true)
    this.start()
    const authorize =
      this.options.authorize ??
      (() => {
        window.open(`${T3_LINK_CONFIG.helperOrigin}/authorize`, '_blank', 'noopener,noreferrer')
      })
    authorize()
  }

  disconnect = (): void => {
    this.savePreference(false)
    this.stop()
  }

  dispose(): void {
    this.stopSession()
    this.stop()
  }

  private follow(uid: string | null): void {
    if (uid === this.uid) return
    this.stop()
    this.uid = uid
    if (!uid) return
    try {
      if (this.storage?.getItem(`${T3_LINK_CONFIG.preferencePrefix}${uid}`) === 'true') this.start()
    } catch {
      this.store.setState({ status: 'off' })
    }
  }

  private savePreference(enabled: boolean): void {
    if (!this.uid) return
    const key = `${T3_LINK_CONFIG.preferencePrefix}${this.uid}`
    try {
      if (enabled) this.storage?.setItem(key, 'true')
      else this.storage?.removeItem(key)
    } catch {
      return
    }
  }

  private start(): void {
    this.stop()
    this.store.setState({ enabled: true, status: 'connecting', at: null })
    void this.poll()
    this.interval = setInterval(() => {
      void this.poll()
    }, T3_LINK_CONFIG.pollMs)
  }

  private stop(): void {
    this.sequence += 1
    clearInterval(this.interval)
    clearTimeout(this.staleTimer)
    this.interval = undefined
    this.staleTimer = undefined
    this.request?.abort()
    this.request = null
    this.store.setState({ enabled: false, status: 'off', at: null })
    this.options.emit({ active: false, at: this.now() })
  }

  private fail(status: LinkStatus): void {
    clearTimeout(this.staleTimer)
    this.staleTimer = undefined
    this.store.setState({ status, at: null })
    this.options.emit({ active: false, at: this.now() })
  }

  private async poll(): Promise<void> {
    if (!this.get().enabled || this.request) return
    const controller = new AbortController()
    const sequence = this.sequence
    this.request = controller
    const timeout = setTimeout(() => controller.abort(), T3_LINK_CONFIG.timeoutMs)
    try {
      const response = await this.fetch(`${T3_LINK_CONFIG.helperOrigin}/activity`, {
        signal: controller.signal,
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
      })
      if (sequence !== this.sequence) return
      if (!response.ok) {
        this.fail(response.status === 401 ? 'approval' : 'unavailable')
        return
      }
      const activity = readActivity(await response.json(), this.now())
      if (sequence !== this.sequence) return
      this.acceptActivity(activity)
    } catch {
      if (sequence !== this.sequence) return
      this.fail('unavailable')
    } finally {
      clearTimeout(timeout)
      if (this.request === controller) this.request = null
    }
  }

  private acceptActivity(activity: { active: boolean; at: number }): void {
    this.store.setState({ status: activity.active ? 'active' : 'idle', at: activity.at })
    this.options.emit(activity)
    clearTimeout(this.staleTimer)
    this.staleTimer = setTimeout(
      () => this.fail('unavailable'),
      Math.max(0, activity.at + T3_LINK_CONFIG.staleMs - this.now()),
    )
  }
}

export { T3LinkService }

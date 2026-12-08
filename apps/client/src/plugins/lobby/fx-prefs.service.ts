import type { Dispose } from '@/kernel/sdk.ts'

interface FxPrefsSnapshot {
  reduceFlashing: boolean
  muted: boolean
}

const FX_PREFS_CONFIG = {
  storagePrefix: 'gather:fx-prefs:',
  reducedMotionQuery: '(prefers-reduced-motion: reduce)',
} as const

type Listener = (prefs: FxPrefsSnapshot) => void

const systemReducedMotion = (): boolean =>
  globalThis.matchMedia?.(FX_PREFS_CONFIG.reducedMotionQuery).matches ?? false

class FxPrefs {
  private uid: string | null = null
  private state: FxPrefsSnapshot = { reduceFlashing: systemReducedMotion(), muted: false }
  private readonly listeners = new Set<Listener>()

  readonly get = (): FxPrefsSnapshot => this.state

  readonly subscribe = (listener: Listener): Dispose => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  useUser(uid: string | null): void {
    if (uid === this.uid) return
    this.uid = uid
    this.state = { reduceFlashing: systemReducedMotion(), muted: false, ...this.read() }
    this.emit()
  }

  set(change: Partial<FxPrefsSnapshot>): void {
    this.state = { ...this.state, ...change }
    this.write()
    this.emit()
  }

  private read(): Partial<FxPrefsSnapshot> {
    if (!this.uid) return {}
    try {
      const raw = globalThis.localStorage?.getItem(`${FX_PREFS_CONFIG.storagePrefix}${this.uid}`)
      const parsed: unknown = raw ? JSON.parse(raw) : null
      if (typeof parsed !== 'object' || parsed === null) return {}
      const record = parsed as Record<string, unknown>
      return {
        ...(typeof record.reduceFlashing === 'boolean'
          ? { reduceFlashing: record.reduceFlashing }
          : {}),
        ...(typeof record.muted === 'boolean' ? { muted: record.muted } : {}),
      }
    } catch {
      return {}
    }
  }

  private write(): void {
    if (!this.uid) return
    try {
      globalThis.localStorage?.setItem(
        `${FX_PREFS_CONFIG.storagePrefix}${this.uid}`,
        JSON.stringify(this.state),
      )
    } catch {
      return
    }
  }

  private emit(): void {
    this.listeners.forEach((listener) => listener(this.state))
  }
}

export { FxPrefs }
export type { FxPrefsSnapshot }

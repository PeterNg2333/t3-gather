import * as z from 'zod/mini'
import { persist, type PersistStorage } from 'zustand/middleware'
import { createStore, type StoreApi } from 'zustand/vanilla'
import type { Dispose } from '@/kernel/sdk.ts'
import { fxStorage } from '@/plugins/lobby/cache/browser-storage.helper.ts'

interface FxPrefsSnapshot {
  reduceFlashing: boolean
  muted: boolean
}

interface FxPrefsState {
  uid: string | null
  current: FxPrefsSnapshot
  byUser: Record<string, Partial<FxPrefsSnapshot>>
}

type PersistedPrefs = Pick<FxPrefsState, 'byUser'>

const FX_PREFS_CONFIG = {
  storageName: 'gather:fx-prefs',
  reducedMotionQuery: '(prefers-reduced-motion: reduce)',
} as const

const StoredPrefsSchema = z.object({
  byUser: z.record(
    z.string(),
    z.object({ reduceFlashing: z.optional(z.boolean()), muted: z.optional(z.boolean()) }),
  ),
})

type Listener = (prefs: FxPrefsSnapshot) => void

const defaults = (): FxPrefsSnapshot => ({
  reduceFlashing: globalThis.matchMedia?.(FX_PREFS_CONFIG.reducedMotionQuery).matches ?? false,
  muted: false,
})

class FxPrefs {
  private readonly store: StoreApi<FxPrefsState>

  constructor(storage: PersistStorage<PersistedPrefs> | undefined = fxStorage<PersistedPrefs>()) {
    this.store = createStore<FxPrefsState>()(
      persist((): FxPrefsState => ({ uid: null, current: defaults(), byUser: {} }), {
        name: FX_PREFS_CONFIG.storageName,
        version: 1,
        storage,
        partialize: ({ byUser }) => ({ byUser }),
        merge: (persisted, state) => {
          const parsed = StoredPrefsSchema.safeParse(persisted)
          return { ...state, byUser: parsed.success ? parsed.data.byUser : {} }
        },
      }),
    )
  }

  readonly get = (): FxPrefsSnapshot => this.store.getState().current

  readonly subscribe = (listener: Listener): Dispose =>
    this.store.subscribe((state, previous) => {
      if (state.current !== previous.current) listener(state.current)
    })

  useUser(uid: string | null): void {
    const { uid: active, byUser } = this.store.getState()
    if (uid === active) return
    this.store.setState({
      uid,
      current: { ...defaults(), ...(uid ? byUser[uid] : {}) },
    })
  }

  set(change: Partial<FxPrefsSnapshot>): void {
    this.store.setState(({ uid, current, byUser }) => {
      const next = { ...current, ...change }
      return { current: next, byUser: uid ? { ...byUser, [uid]: next } : byUser }
    })
  }
}

export { FxPrefs }
export type { FxPrefsSnapshot }

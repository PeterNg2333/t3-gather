import * as z from 'zod/mini'
import { persist, type PersistStorage } from 'zustand/middleware'
import { createStore, type StoreApi } from 'zustand/vanilla'
import type { Dispose, KernelContext } from '@/kernel/sdk.ts'
import { readEffectSpec } from '@/shared/lobby/fx/fx-spec.dto.ts'
import type { EffectSpec } from '@/shared/lobby/fx/fx.types.ts'
import { fxStorage } from '@/plugins/lobby/cache/browser-storage.helper.ts'

const SAVED_EFFECTS = {
  storageName: 'gather:fx-saved',
  slotCount: 3,
  firstHotkey: 5,
} as const

interface SavedEffect {
  spec: EffectSpec
  savedAt: number
}

type SavedSlot = SavedEffect | null
type SavedSlots = readonly SavedSlot[]

interface StoredSlot {
  spec: unknown
  savedAt: number
}

interface SavedEffectsState {
  uid: string | null
  current: SavedSlots
  byUser: Record<string, (StoredSlot | null)[]>
}

type PersistedSaved = Pick<SavedEffectsState, 'byUser'>

const StoredSchema = z.object({
  byUser: z.record(
    z.string(),
    z.array(z.nullable(z.object({ spec: z.unknown(), savedAt: z.number() }))),
  ),
})

const emptySlots = (): SavedSlots => Array.from({ length: SAVED_EFFECTS.slotCount }, () => null)

const readSlots = (stored: readonly (StoredSlot | null)[] | undefined): SavedSlots =>
  emptySlots().map((_, index) => {
    const entry = stored?.[index]
    const spec = entry ? readEffectSpec(entry.spec) : null
    return entry && spec ? { spec, savedAt: entry.savedAt } : null
  })

const hotkeyOf = (index: number): string => String(SAVED_EFFECTS.firstHotkey + index)

class SavedEffects {
  private readonly store: StoreApi<SavedEffectsState>
  private readonly stop: Dispose

  constructor(
    ctx: Pick<KernelContext, 'session'>,
    storage: PersistStorage<PersistedSaved> | undefined = fxStorage<PersistedSaved>(),
  ) {
    this.store = createStore<SavedEffectsState>()(
      persist((): SavedEffectsState => ({ uid: null, current: emptySlots(), byUser: {} }), {
        name: SAVED_EFFECTS.storageName,
        version: 1,
        storage,
        partialize: ({ byUser }) => ({ byUser }),
        merge: (persisted, state) => {
          const parsed = StoredSchema.safeParse(persisted)
          const byUser = parsed.success ? parsed.data.byUser : {}
          return { ...state, byUser, current: readSlots(state.uid ? byUser[state.uid] : []) }
        },
      }),
    )
    this.stop = ctx.session.subscribe((session) => this.useUser(session?.me.uid ?? null))
    this.useUser(ctx.session.get()?.me.uid ?? null)
  }

  readonly slots = (): SavedSlots => this.store.getState().current

  readonly subscribe = (listener: () => void): Dispose =>
    this.store.subscribe((state, previous) => {
      if (state.current !== previous.current) listener()
    })

  private useUser(uid: string | null): void {
    const { uid: active, byUser } = this.store.getState()
    if (uid === active) return
    this.store.setState({ uid, current: readSlots(uid ? byUser[uid] : []) })
  }

  put(index: number, spec: EffectSpec, now = Date.now()): boolean {
    const { uid, current, byUser } = this.store.getState()
    if (!uid || !Number.isInteger(index) || index < 0 || index >= current.length) return false
    const next = current.map((slot, at) => (at === index ? { spec, savedAt: now } : slot))
    this.store.setState({ current: next, byUser: { ...byUser, [uid]: [...next] } })
    return true
  }

  dispose(): void {
    this.stop()
  }
}

export { SAVED_EFFECTS, SavedEffects, hotkeyOf }
export type { SavedEffect, SavedSlot, SavedSlots }

import * as z from 'zod/mini'
import { createStore } from 'zustand/vanilla'
import type { Dispose, KernelContext } from '@/kernel/sdk.ts'
import { readEffectSpec } from '@/shared/lobby/fx/fx-spec.dto.ts'
import type { EffectSpec } from '@/shared/lobby/fx/fx.types.ts'
import { browserStorage } from '@/plugins/lobby/cache/browser-storage.helper.ts'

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

const SlotSchema = z.object({ spec: z.unknown(), savedAt: z.number() })
const LegacySchema = z.object({
  version: z.literal(1),
  state: z.object({ byUser: z.record(z.string(), z.array(z.unknown())) }),
})

const emptySlots = (): SavedSlots => Array.from({ length: SAVED_EFFECTS.slotCount }, () => null)

const slotKey = (uid: string, index: number) => `${SAVED_EFFECTS.storageName}:${uid}:${index}`

const readJson = (key: string): unknown => {
  const raw = browserStorage.getItem(key)
  if (typeof raw !== 'string') return undefined
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

const readSlots = (uid: string): SavedSlots => {
  const legacy = LegacySchema.safeParse(readJson(SAVED_EFFECTS.storageName))
  const previous = legacy.success ? legacy.data.state.byUser[uid] : undefined
  return emptySlots().map((_, index) => {
    const raw = readJson(slotKey(uid, index))
    const entry = SlotSchema.safeParse(raw === undefined ? previous?.[index] : raw)
    if (!entry.success) return null
    const spec = readEffectSpec(entry.data.spec)
    return spec ? { spec, savedAt: entry.data.savedAt } : null
  })
}

const hotkeyOf = (index: number): string => String(SAVED_EFFECTS.firstHotkey + index)

class SavedEffects {
  private readonly store = createStore<SavedSlots>(emptySlots)
  private uid: string | null = null
  private readonly stop: Dispose

  constructor(ctx: Pick<KernelContext, 'session'>) {
    this.stop = ctx.session.subscribe((session) => this.useUser(session?.me.uid ?? null))
    this.useUser(ctx.session.get()?.me.uid ?? null)
  }

  readonly slots = this.store.getState
  readonly subscribe = this.store.subscribe

  private useUser(uid: string | null): void {
    if (uid === this.uid) return
    this.uid = uid
    this.store.setState(uid ? readSlots(uid) : emptySlots(), true)
  }

  put(index: number, spec: EffectSpec, now = Date.now()): boolean | 'temporary' {
    const uid = this.uid
    const current = this.slots()
    if (!uid || !Number.isInteger(index) || index < 0 || index >= current.length) return false
    const key = slotKey(uid, index)
    const slot = { spec, savedAt: now }
    const encoded = JSON.stringify(slot)
    browserStorage.setItem(key, encoded)
    const persisted = browserStorage.getItem(key) === encoded
    this.store.setState(
      current.map((old, at) => (at === index ? slot : old)),
      true,
    )
    return persisted || 'temporary'
  }

  dispose(): void {
    this.stop()
  }
}

export { SAVED_EFFECTS, SavedEffects, hotkeyOf }
export type { SavedEffect, SavedSlot, SavedSlots }

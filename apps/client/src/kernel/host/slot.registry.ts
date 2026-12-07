import type { StoreApi } from 'zustand/vanilla'
import type { PluginHostState, RegisteredSlot, SlotEntry } from '@/kernel/types.ts'
import type { Dispose, SlotName } from '@/shared/types.ts'

const createEmptySlotMap = (): Record<SlotName, RegisteredSlot[]> => ({
  stage: [],
  sidebar: [],
  topbar: [],
  modal: [],
  composer: [],
})

class SlotRegistry {
  private readonly store: StoreApi<PluginHostState>

  constructor(store: StoreApi<PluginHostState>) {
    this.store = store
  }

  register(pluginId: string, slotName: SlotName, entry: SlotEntry): Dispose {
    const registeredEntry: RegisteredSlot = { ...entry, pluginId }

    this.store.setState((currentState) => {
      const remainingEntries = currentState.slots[slotName].filter(
        (existingEntry) => existingEntry.pluginId !== pluginId || existingEntry.id !== entry.id,
      )
      const sortedEntries = [...remainingEntries, registeredEntry].toSorted(
        (firstEntry, secondEntry) => firstEntry.order - secondEntry.order,
      )

      return {
        slots: {
          ...currentState.slots,
          [slotName]: sortedEntries,
        },
      }
    })

    return () => {
      this.remove(slotName, registeredEntry)
    }
  }

  clearAll(): void {
    this.store.setState({ slots: createEmptySlotMap() })
  }

  private remove(slotName: SlotName, targetEntry: RegisteredSlot): void {
    this.store.setState((currentState) => ({
      slots: {
        ...currentState.slots,
        [slotName]: currentState.slots[slotName].filter(
          (existingEntry) => existingEntry !== targetEntry,
        ),
      },
    }))
  }
}

export { SlotRegistry, createEmptySlotMap }

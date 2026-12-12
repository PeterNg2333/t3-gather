import { useSyncExternalStore } from 'react'
import { hotkeyOf, type SavedEffects } from './saved-effects.service.ts'

const SLOT_CLASS =
  'min-h-10 max-w-32 truncate rounded-full px-2 py-1 hover:bg-white/20 disabled:opacity-40 sm:max-w-40 sm:px-3'
const EMPTY_CLASS = `${SLOT_CLASS} opacity-50`

const SavedEffectsBar = ({
  saved,
  replay,
  disabled,
}: {
  saved: SavedEffects
  replay: (index: number) => void
  disabled: boolean
}) => {
  const slots = useSyncExternalStore(saved.subscribe, saved.slots)
  return (
    <section
      aria-label="Saved effects"
      className="flex items-center gap-1 whitespace-nowrap rounded-full bg-black/60 px-2 py-1 text-xs text-white shadow-lg sm:gap-2 sm:text-sm"
    >
      {slots.map((slot, index) => {
        const key = hotkeyOf(index)
        return (
          <button
            key={key}
            type="button"
            disabled={disabled}
            title={slot ? `Play '${slot.spec.name}' again (key ${key})` : undefined}
            aria-label={slot ? `${key} Replay ${slot.spec.name}` : `${key} Empty effect slot`}
            onClick={() => replay(index)}
            className={slot ? SLOT_CLASS : EMPTY_CLASS}
          >
            {key} {slot ? slot.spec.name : 'Empty'}
          </button>
        )
      })}
    </section>
  )
}

export { SavedEffectsBar }

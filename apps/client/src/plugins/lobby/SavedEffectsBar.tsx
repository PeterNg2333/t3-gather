import { useSyncExternalStore } from 'react'
import { Plus, Sparkles } from 'lucide-react'
import { EFFECT_TILE, KEY_CLASS } from './shortcut.constants.ts'
import { hotkeyOf, type SavedEffects } from './fx/saved-effects.service.ts'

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
    <section aria-label="Saved effects" className="flex gap-[clamp(6px,1.2cqw,10px)]">
      {slots.map((slot, index) => {
        const key = hotkeyOf(index)
        return (
          <button
            key={key}
            type="button"
            disabled={disabled}
            title={slot ? `Play '${slot.spec.name}' again (key ${key})` : `Empty slot ${key}`}
            aria-label={slot ? `${key} Replay ${slot.spec.name}` : `${key} Empty effect slot`}
            onClick={() => replay(index)}
            className={EFFECT_TILE}
          >
            {slot ? (
              <span className="grid w-full min-w-0 place-items-center gap-0.5 pb-2">
                <Sparkles size={19} className="text-violet-300" />
                <span className="hidden max-w-full truncate px-1 text-[10px] leading-3 @min-[700px]:block">
                  {slot.spec.name}
                </span>
              </span>
            ) : (
              <Plus size={20} className="text-slate-400" />
            )}
            <kbd className={KEY_CLASS}>{key}</kbd>
          </button>
        )
      })}
    </section>
  )
}

export { SavedEffectsBar }

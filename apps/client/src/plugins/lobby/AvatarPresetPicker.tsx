import { AVATAR_PRESETS, normalizeAvatarPresetId } from '@/shared/lobby/avatar-presets.catalog.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'
import { AvatarSprite } from '@/shared/components/AvatarSprite.tsx'

interface AvatarPresetPickerProps {
  value: string
  themes: readonly (LobbyTheme | undefined)[]
  onSelect(presetId: string): void
  disabled?: boolean
  label?: string
  gridClassName?: string
}

const PRESET_CARD_CLASS = [
  'flex min-w-0 flex-col items-center gap-1.5 rounded-xl border border-white/15 bg-black/20 px-2 py-2.5 text-center transition',
  'hover:border-white/35 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-sky-300 disabled:opacity-50',
  'aria-checked:border-sky-300 aria-checked:bg-sky-400/15',
].join(' ')

const AvatarPresetPicker = ({
  value,
  themes,
  onSelect,
  disabled = false,
  label = 'Avatar',
  gridClassName = 'grid-cols-2 sm:grid-cols-4',
}: AvatarPresetPickerProps) => {
  const selectedId = value ? normalizeAvatarPresetId(value) : ''

  return (
    <div role="radiogroup" aria-label={label} className={`grid gap-2 ${gridClassName}`}>
      {AVATAR_PRESETS.map((preset) => (
        <button
          key={preset.id}
          type="button"
          role="radio"
          aria-checked={selectedId === preset.id}
          aria-label={preset.label}
          disabled={disabled}
          onClick={() => onSelect(preset.id)}
          className={PRESET_CARD_CLASS}
        >
          <AvatarSprite
            presetId={preset.id}
            themes={themes}
            className="h-12 w-8 shrink-0"
            fallbackLabel={preset.label}
          />
          <span className="w-full truncate text-xs font-medium" title={preset.label}>
            {preset.label}
          </span>
        </button>
      ))}
    </div>
  )
}

export { AvatarPresetPicker }
export type { AvatarPresetPickerProps }

import { useState } from 'react'
import type { Facing, LobbyTheme, SessionPort } from '@/kernel/sdk.ts'
import { AvatarSprite } from '@/shared/components/AvatarSprite.tsx'
import {
  normalizeAvatarPresetId,
  type AvatarPresetOption,
} from '@/shared/lobby/avatar-presets.catalog.ts'
import { isModularAvatarId } from '@/shared/lobby/modular-avatar.helper.ts'

const GALLERY_FACINGS: readonly { readonly id: Facing; readonly label: string }[] = [
  { id: 'down', label: 'Front' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
  { id: 'up', label: 'Back' },
] as const

const AppearanceGalleryPresetDetails = ({
  preset,
  session,
  themes,
  busy,
  onApplyPreset,
}: {
  preset: AvatarPresetOption
  session: SessionPort
  themes: readonly (LobbyTheme | undefined)[]
  busy: boolean
  onApplyPreset(presetId: string): void
}) => {
  const [facing, setFacing] = useState<Facing>('down')
  const ref = session.me.appearanceRef
  const hasActiveRef = Boolean(ref && ref.source !== 'default')
  const hasLegacy = !ref && Boolean(session.me.avatar.assetId || session.me.avatar.customImageUrl)
  const alreadySelected =
    !hasActiveRef &&
    !hasLegacy &&
    !isModularAvatarId(session.me.avatar.presetId) &&
    normalizeAvatarPresetId(session.me.avatar.presetId) === preset.id

  return (
    <>
      <div className="flex flex-col items-center gap-2 rounded-xl bg-black/25 p-3">
        <AvatarSprite
          presetId={preset.id}
          themes={themes}
          facing={facing}
          className="h-24 w-16"
          fallbackLabel={preset.label}
        />
        <div role="group" aria-label="Character preview direction" className="flex gap-1">
          {GALLERY_FACINGS.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={facing === option.id}
              onClick={() => setFacing(option.id)}
              className="rounded-md bg-white/10 px-2 py-0.5 text-xs hover:bg-white/20 aria-pressed:bg-sky-400 aria-pressed:text-slate-950"
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
      <h3 className="font-medium">{preset.label}</h3>
      <p className="text-sm opacity-70">Built-in character · four directions</p>
      <button
        type="button"
        disabled={busy || alreadySelected}
        onClick={() => onApplyPreset(preset.id)}
        className="rounded-lg bg-sky-400 px-3 py-2 text-sm text-slate-950 disabled:opacity-40"
      >
        Apply character
      </button>
    </>
  )
}

export { AppearanceGalleryPresetDetails }

import type { LobbyTheme } from '@/kernel/sdk.ts'
import type { AppearanceManifest } from '@/shared/assets/appearance-package.dto.ts'
import { officialAppearanceKey } from '@/shared/assets/official-appearance.catalog.ts'
import { AvatarSprite } from '@/shared/components/AvatarSprite.tsx'
import type { AvatarPresetOption } from '@/shared/lobby/avatar-presets.catalog.ts'
import type { PersonalItem } from './appearance-gallery-personal.hook.ts'
import { presetSelectionKey } from './appearance-gallery.helper.ts'

interface GalleryItem {
  manifest: AppearanceManifest
  thumbnailUrl: string | null
}

const AppearanceGalleryCards = ({
  items,
  presets,
  themes,
  selectedId,
  personalItems,
  onSelect,
}: {
  items: readonly GalleryItem[]
  presets: readonly AvatarPresetOption[]
  themes: readonly (LobbyTheme | undefined)[]
  selectedId: string
  personalItems: readonly PersonalItem[]
  onSelect(id: string): void
}) => (
  <div className="grid auto-rows-min grid-cols-2 gap-2 p-3">
    {personalItems.map((personal, index) => (
      <button
        key={personal.key}
        type="button"
        aria-label={index === 0 ? 'Preview my appearance' : `Preview ${personal.manifest.name}`}
        aria-pressed={selectedId === personal.key}
        className="flex min-w-0 flex-col items-center gap-2 rounded-xl border border-white/15 bg-white/5 p-3 aria-pressed:border-sky-300"
        onClick={() => onSelect(personal.key)}
      >
        {personal.thumbnail ? (
          <img src={personal.thumbnail} alt="" className="h-20 w-20 object-contain" />
        ) : (
          <span className="h-20 w-20 rounded-lg bg-white/10" />
        )}
        <span className="w-full truncate text-center text-sm" title={personal.manifest.name}>
          {personal.manifest.name}
        </span>
      </button>
    ))}
    {items.map(({ manifest, thumbnailUrl }) => (
      <button
        key={`${manifest.packageId}/${manifest.versionId}`}
        type="button"
        aria-label={`Preview ${manifest.name ?? manifest.packageId} ${manifest.versionId}`}
        aria-pressed={selectedId === officialAppearanceKey(manifest)}
        className="flex min-w-0 flex-col items-center gap-2 rounded-xl border border-white/15 bg-white/5 p-3 aria-pressed:border-sky-300"
        onClick={() => onSelect(officialAppearanceKey(manifest))}
      >
        {thumbnailUrl ? (
          <img src={thumbnailUrl} alt="" loading="lazy" className="h-20 w-20 object-contain" />
        ) : (
          <span className="h-20 w-20 rounded-lg bg-white/10" />
        )}
        <span
          className="w-full truncate text-center text-sm"
          title={manifest.name ?? manifest.packageId}
        >
          {manifest.name ?? manifest.packageId}
        </span>
      </button>
    ))}
    {presets.map((preset) => {
      const key = presetSelectionKey(preset.id)
      return (
        <button
          key={key}
          type="button"
          aria-label={`Preview ${preset.label}`}
          aria-pressed={selectedId === key}
          className="flex min-w-0 flex-col items-center gap-2 rounded-xl border border-white/15 bg-white/5 p-3 aria-pressed:border-sky-300"
          onClick={() => onSelect(key)}
        >
          <span className="grid h-20 w-20 place-items-center">
            <AvatarSprite
              presetId={preset.id}
              themes={themes}
              className="h-18 w-12"
              fallbackLabel={preset.label}
            />
          </span>
          <span className="w-full truncate text-center text-sm" title={preset.label}>
            {preset.label}
          </span>
        </button>
      )
    })}
  </div>
)

export { AppearanceGalleryCards }
export type { GalleryItem }

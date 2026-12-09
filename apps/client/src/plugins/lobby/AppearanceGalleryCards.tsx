import type { AppearanceManifest } from '@/shared/assets/appearance-package.dto.ts'
import { officialAppearanceKey } from '@/shared/assets/official-appearance.catalog.ts'

interface GalleryItem {
  manifest: AppearanceManifest
  thumbnailUrl: string | null
}

const AppearanceGalleryCards = ({
  items,
  selectedId,
  showPersonal,
  personalThumbnail,
  personalName,
  onSelect,
  onPersonalSelect,
}: {
  items: readonly GalleryItem[]
  selectedId: string
  showPersonal: boolean
  personalThumbnail: string | null
  personalName: string
  onSelect(id: string): void
  onPersonalSelect(): void
}) => (
  <div className="grid auto-rows-min grid-cols-2 gap-2 p-3">
    {showPersonal && (
      <button
        type="button"
        aria-label="Preview my appearance"
        aria-pressed={selectedId === 'personal'}
        className="flex min-w-0 flex-col items-center gap-2 rounded-xl border border-white/15 bg-white/5 p-3 aria-pressed:border-sky-300"
        onClick={onPersonalSelect}
      >
        {personalThumbnail ? (
          <img src={personalThumbnail} alt="" className="h-20 w-20 object-contain" />
        ) : (
          <span className="h-20 w-20 rounded-lg bg-white/10" />
        )}
        <span className="w-full truncate text-center text-sm" title={personalName}>
          {personalName}
        </span>
      </button>
    )}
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
  </div>
)

export { AppearanceGalleryCards }
export type { GalleryItem }

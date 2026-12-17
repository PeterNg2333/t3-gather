import type { LobbyTheme, SessionPort } from '@/kernel/sdk.ts'
import type { AppearanceManifest, AppearanceRef } from '@/shared/assets/appearance-package.dto.ts'
import type { AssetSource } from '@/shared/assets/manifest.dto.ts'
import type { AvatarPresetOption } from '@/shared/lobby/avatar-presets.catalog.ts'
import { AppearanceGalleryCache } from './AppearanceGalleryCache.tsx'
import { AppearanceGalleryPresetDetails } from './AppearanceGalleryPresetDetails.tsx'
import { AppearanceGalleryPreview } from './AppearanceGalleryPreview.tsx'
import type { GalleryItem } from './AppearanceGalleryCards.tsx'
import type { PersonalItem, PersonalRef } from './appearance-gallery-personal.hook.ts'

interface DetailBase {
  session: SessionPort
  assets: Readonly<Record<string, AssetSource>>
  fallbackAssets: Readonly<Record<string, AssetSource>>
  extraFrames: boolean
  busy: boolean
  onApply(ref: AppearanceRef): void
}

const personalSummary = (manifest: AppearanceManifest | null, personalError: boolean): string => {
  if (manifest) return `${manifest.packageId} · ${manifest.versionId} · ${manifest.style}`
  return personalError ? 'Package unavailable' : 'Checking package…'
}

const PersonalDetails = ({
  manifest,
  personalRef,
  personalError,
  session,
  assets,
  fallbackAssets,
  extraFrames,
  busy,
  onApply,
}: DetailBase & {
  manifest: AppearanceManifest | null
  personalRef: PersonalRef | null
  personalError: boolean
}) => {
  const current = session.me.appearanceRef
  const alreadySelected =
    current?.source === 'personal' &&
    current.packageId === personalRef?.packageId &&
    current.versionId === personalRef?.versionId
  return (
    <>
      {manifest && personalRef && (
        <AppearanceGalleryPreview
          manifest={manifest}
          appearanceRef={personalRef}
          session={session}
          assets={assets}
          fallbackAssets={fallbackAssets}
          extraFrames={extraFrames}
        />
      )}
      <h3 className="font-medium">{manifest?.name ?? 'My appearance'}</h3>
      <p className="text-sm opacity-70">{personalSummary(manifest, personalError)}</p>
      {personalError && (
        <p role="status" className="text-xs text-rose-300">
          Thumbnail unavailable. Select the card to retry.
        </p>
      )}
      {personalRef && !alreadySelected && (
        <button
          type="button"
          disabled={busy}
          onClick={() => onApply(personalRef)}
          className="rounded-lg bg-sky-400 px-3 py-2 text-sm text-slate-950 disabled:opacity-40"
        >
          Apply my appearance
        </button>
      )}
    </>
  )
}

const OfficialDetails = ({
  selected,
  session,
  assets,
  fallbackAssets,
  extraFrames,
  busy,
  onApply,
}: DetailBase & { selected: GalleryItem }) => {
  const { manifest } = selected
  const current = session.me.appearanceRef
  const alreadySelected =
    current?.source === 'official' &&
    current.packageId === manifest.packageId &&
    current.versionId === manifest.versionId
  return (
    <>
      <AppearanceGalleryPreview
        manifest={manifest}
        appearanceRef={{
          source: 'official',
          packageId: manifest.packageId,
          versionId: manifest.versionId,
        }}
        session={session}
        assets={assets}
        fallbackAssets={fallbackAssets}
        extraFrames={extraFrames}
      />
      <h3 className="font-medium">{manifest.name ?? manifest.packageId}</h3>
      <p className="text-sm opacity-70">
        Version {manifest.versionId} · {manifest.style} · four directions
      </p>
      <button
        type="button"
        disabled={busy || alreadySelected}
        onClick={() =>
          onApply({
            source: 'official',
            packageId: manifest.packageId,
            versionId: manifest.versionId,
          })
        }
        className="rounded-lg bg-sky-400 px-3 py-2 text-sm text-slate-950 disabled:opacity-40"
      >
        Apply appearance
      </button>
    </>
  )
}

const DetailBody = ({
  selectedId,
  selected,
  selectedPreset,
  themes,
  personalItem,
  base,
  onApplyPreset,
}: {
  selectedId: string
  selected: GalleryItem | undefined
  selectedPreset: AvatarPresetOption | null
  themes: readonly (LobbyTheme | undefined)[]
  personalItem: PersonalItem | null
  base: DetailBase
  onApplyPreset(presetId: string): void
}) => {
  if (selectedId.startsWith('personal/')) {
    return (
      <PersonalDetails
        {...base}
        manifest={personalItem?.manifest ?? null}
        personalRef={personalItem?.ref ?? null}
        personalError={personalItem?.error ?? false}
      />
    )
  }
  if (selectedPreset) {
    return (
      <AppearanceGalleryPresetDetails
        key={selectedPreset.id}
        preset={selectedPreset}
        session={base.session}
        themes={themes}
        busy={base.busy}
        onApplyPreset={onApplyPreset}
      />
    )
  }
  if (selected) {
    return <OfficialDetails {...base} selected={selected} />
  }
  return <p className="text-sm opacity-70">Select an appearance.</p>
}

const AppearanceGalleryDetails = ({
  selectedId,
  selected,
  selectedPreset,
  themes,
  personalItem,
  session,
  assets,
  fallbackAssets,
  extraFrames,
  busy,
  error,
  onApply,
  onApplyPreset,
  onExtraFramesChange,
}: DetailBase & {
  selectedId: string
  selected: GalleryItem | undefined
  selectedPreset: AvatarPresetOption | null
  themes: readonly (LobbyTheme | undefined)[]
  personalItem: PersonalItem | null
  error: string
  onApplyPreset(presetId: string): void
  onExtraFramesChange(value: boolean): void
}) => {
  const current = session.me.appearanceRef
  const base = { session, assets, fallbackAssets, extraFrames, busy, onApply }
  return (
    <aside
      className="space-y-3 border-t border-white/10 p-4 sm:border-t-0 sm:border-l"
      aria-label="Appearance details"
    >
      <DetailBody
        selectedId={selectedId}
        selected={selected}
        selectedPreset={selectedPreset}
        themes={themes}
        personalItem={personalItem}
        base={base}
        onApplyPreset={onApplyPreset}
      />
      <button
        type="button"
        disabled={busy || current?.source === 'default'}
        onClick={() => onApply({ source: 'default' })}
        className="block rounded-lg bg-white/10 px-3 py-2 text-sm disabled:opacity-40"
      >
        Use default
      </button>
      <AppearanceGalleryCache
        session={session}
        extraFrames={extraFrames}
        onExtraFramesChange={onExtraFramesChange}
      />
      {error && (
        <p role="alert" className="text-sm text-rose-300">
          {error}
        </p>
      )}
    </aside>
  )
}

export { AppearanceGalleryDetails }

import { useState } from 'react'
import type { AssetLibraryService } from '@/kernel/sdk.ts'
import { AssetLibraryPanel } from '@/shared/components/AssetLibraryPanel.tsx'
import type { ArtKind } from './profile.hooks.ts'
import { NANO_BANANA_AVATAR_PROMPT } from '@/shared/assets/action-pattern.helper.ts'

const ArtworkPreview = ({
  url,
  alt,
  label,
  disabled,
  onClear,
}: {
  url: string
  alt: string
  label: string
  disabled: boolean
  onClear(): void
}) => (
  <div className="flex items-center gap-3">
    <img src={url} alt={alt} className="h-16 w-16 object-contain" />
    <button type="button" disabled={disabled} onClick={onClear}>
      {label}
    </button>
  </div>
)

const ArtworkPicker = ({
  kind,
  onKind,
  assets,
  state,
  busy,
  onSelect,
}: {
  kind: ArtKind
  onKind(kind: ArtKind): void
  assets: AssetLibraryService
  state: ReturnType<AssetLibraryService['get']>
  busy: boolean
  onSelect(id: string): void
}) => (
  <>
    <label className="flex flex-col gap-1 text-sm">
      Customize
      <select
        value={kind}
        onChange={(event) => onKind(event.target.value as ArtKind)}
        className="rounded-lg bg-slate-800 px-3 py-2"
      >
        <option value="avatar">Outfit / appearance</option>
        <option value="actions">Optional action sheet</option>
        <option value="mount">Mount</option>
      </select>
    </label>
    {kind === 'mount' && (
      <p className="text-xs opacity-70">
        Upload one side view facing right, or a sheet of three equal frames in a row: side (facing
        right) | front | back.
      </p>
    )}
    <AssetLibraryPanel
      library={state.library}
      loading={state.loading || busy}
      kind={kind}
      onUpload={(file, uploadKind) => assets.upload(file, uploadKind)}
      onRemove={(id, assetId) => assets.remove(id, assetId)}
      onSelect={onSelect}
    />
    {state.error && (
      <p role="alert" className="text-rose-300">
        {state.error}
      </p>
    )}
  </>
)

const ActionPatternHelp = ({
  onUseBuiltIn,
  onCopyFailed,
}: {
  onUseBuiltIn(): void
  onCopyFailed(message: string): void
}) => {
  const [copied, setCopied] = useState(false)
  return (
    <details className="rounded-lg bg-black/20 p-3 text-sm">
      <summary>Action pattern & AI prompt</summary>
      <p className="mt-2">
        Optional: upload a 256 × 320 PNG with 4 columns × 5 rows of 64 × 64 frames. Rows: idle,
        walk, interact, farm, celebrate. Skip it to use built-in movement and effects.
      </p>
      <button
        type="button"
        className="mt-2 rounded-lg bg-white/10 px-3 py-2"
        onClick={onUseBuiltIn}
      >
        Use built-in actions
      </button>
      <textarea
        readOnly
        aria-label="Nano Banana prompt"
        value={NANO_BANANA_AVATAR_PROMPT}
        rows={5}
        className="mt-3 w-full rounded-lg bg-black/30 p-2"
      />
      <button
        type="button"
        className="mt-2 rounded-lg bg-sky-400 px-3 py-2 text-slate-950"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(NANO_BANANA_AVATAR_PROMPT)
            setCopied(true)
          } catch {
            onCopyFailed('Copy is unavailable. Select and copy the prompt above.')
          }
        }}
      >
        {copied ? 'Copied' : 'Copy Nano Banana prompt'}
      </button>
    </details>
  )
}

export { ActionPatternHelp, ArtworkPicker, ArtworkPreview }

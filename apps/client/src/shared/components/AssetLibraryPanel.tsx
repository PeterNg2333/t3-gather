import { useState } from 'react'
import {
  ASSET_QUOTA,
  type AssetKind,
  type AssetLibraryDoc,
  type AssetSlotId,
} from '@/shared/data/asset-library.dto.ts'
import { assetUsage } from '@/shared/assets/asset-library.helper.ts'

const AssetLibraryPanel = ({
  library,
  loading,
  kind,
  onUpload,
  onRemove,
  onSelect,
}: {
  library: AssetLibraryDoc
  loading: boolean
  kind: AssetKind
  onUpload(file: File, kind: AssetKind): Promise<string>
  onRemove(id: AssetSlotId, assetId: string): Promise<void>
  onSelect?(id: string): void
}) => {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const usage = assetUsage(library)
  return (
    <section aria-label="Your asset library" className="rounded-xl border border-white/15 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <strong>Your assets</strong>
        <span role="status">
          {usage.count}/{ASSET_QUOTA.count} slots · {Math.ceil(usage.bytes / 1024)}/256 KiB
        </span>
      </div>
      <label className="mt-3 flex flex-col gap-1 text-sm">
        Upload {kind === 'actions' ? 'action sheet' : kind}
        <input
          type="file"
          accept=".svg,.png,image/svg+xml,image/png"
          disabled={busy || loading || usage.count >= ASSET_QUOTA.count}
          onChange={async (event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            setBusy(true)
            setError('')
            try {
              onSelect?.(await onUpload(file, kind))
            } catch (error) {
              setError(error instanceof Error ? error.message : String(error))
            } finally {
              setBusy(false)
            }
          }}
        />
      </label>
      <p className="mt-2 text-xs opacity-70">
        8 shared slots across outfits, actions, mounts, furniture and backgrounds. Each image is
        compressed to at most 32 KiB. Deleting an asset removes it wherever it is used.
      </p>
      {usage.count >= ASSET_QUOTA.count && (
        <p className="mt-2 text-sm" role="status">
          Library full. Delete an old asset to upload again.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-rose-300">
          {error}
        </p>
      )}
      <ul className="mt-3 grid grid-cols-2 gap-2">
        {Object.entries(library.slots).map(
          ([id, asset]) =>
            asset && (
              <li key={id} className="flex items-center gap-2 rounded-lg bg-black/15 p-2">
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  disabled={busy || asset.kind !== kind}
                  onClick={() => onSelect?.(asset.id)}
                  title={`Use ${asset.name}`}
                >
                  <img src={asset.imageUrl} alt="" className="h-10 w-10 object-contain" />
                  <span className="block truncate text-xs">{asset.name}</span>
                  <span className="text-[10px] opacity-60">{asset.kind}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${asset.name}`}
                  className="rounded px-2 py-1 text-sm"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true)
                    setError('')
                    try {
                      await onRemove(id as AssetSlotId, asset.id)
                    } catch (error) {
                      setError(error instanceof Error ? error.message : String(error))
                    } finally {
                      setBusy(false)
                    }
                  }}
                >
                  ×
                </button>
              </li>
            ),
        )}
      </ul>
    </section>
  )
}

export { AssetLibraryPanel }

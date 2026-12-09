import { useEffect, useRef, useState } from 'react'
import { DELETE_FIELD, SERVER_TIME, type KernelContext, type SessionPort } from '@/kernel/sdk.ts'
import type { AppearanceManifest, AppearanceRef } from '@/shared/assets/appearance-package.dto.ts'
import {
  officialAppearanceKey,
  validOfficialAppearances,
} from '@/shared/assets/official-appearance.catalog.ts'
import { AppearanceGalleryPreview } from './AppearanceGalleryPreview.tsx'

interface GalleryItem {
  manifest: AppearanceManifest
  thumbnailUrl: string | null
}

const AppearanceGallery = ({
  ctx,
  session,
  onClose,
}: {
  ctx: KernelContext
  session: SessionPort
  onClose(): void
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => {
      if (dialog?.open) dialog.close()
    }
  }, [])
  const skin = ctx.host.getState().skins[ctx.host.getState().skinId]
  const fallback = ctx.host.getState().skins.default
  const catalog = skin?.lobby.appearancePackages ?? fallback?.lobby.appearancePackages ?? {}
  const assets = skin?.lobby.appearanceAssets ?? fallback?.lobby.appearanceAssets ?? {}
  const fallbackAssets = skin?.lobby.manifest.assets ?? fallback?.lobby.manifest.assets ?? {}
  const items: GalleryItem[] = Object.values(validOfficialAppearances(catalog))
    .filter((manifest) => manifest.galleryVisible !== false)
    .map((manifest) => {
      const thumbnail = manifest.payloads.find((payload) => payload.id === manifest.thumbnailId)
      return {
        manifest,
        thumbnailUrl: thumbnail?.assetKey
          ? (assets[thumbnail.assetKey]?.url ??
            skin?.lobby.manifest.assets[thumbnail.assetKey]?.url ??
            fallback?.lobby.manifest.assets[thumbnail.assetKey]?.url ??
            null)
          : null,
      }
    })
  const [selectedId, setSelectedId] = useState(
    session.me.appearanceRef?.source === 'personal'
      ? 'personal'
      : session.me.appearanceRef?.source === 'official'
        ? officialAppearanceKey(session.me.appearanceRef)
        : items[0]
          ? officialAppearanceKey(items[0].manifest)
          : '',
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [cacheEnabled, setCacheEnabled] = useState(
    session.personalAppearance?.cacheEnabled() ?? false,
  )
  const [extraFrames, setExtraFrames] = useState(
    session.personalAppearance?.useExtraFrames() ?? false,
  )
  const [personalManifest, setPersonalManifest] = useState<AppearanceManifest | null>(null)
  const [personalRef, setPersonalRef] = useState<Extract<
    AppearanceRef,
    { source: 'personal' }
  > | null>(null)
  const [personalThumbnail, setPersonalThumbnail] = useState<string | null>(null)
  const [personalRetry, setPersonalRetry] = useState(0)
  const [personalError, setPersonalError] = useState(false)
  const [cacheStatus, setCacheStatus] = useState('')
  const [cacheBytes, setCacheBytes] = useState<number | null>(null)
  const selected = items.find((item) => officialAppearanceKey(item.manifest) === selectedId)
  const current = session.me.appearanceRef
  useEffect(() => {
    const service = session.personalAppearance
    if (!service) return
    let disposed = false
    void service.cacheUsageBytes().then((bytes) => {
      if (!disposed) setCacheBytes(bytes)
    })
    return () => {
      disposed = true
    }
  }, [session.personalAppearance])
  useEffect(() => {
    if (!session.personalAppearance) return
    let disposed = false
    let objectUrl: string | null = null
    const service = session.personalAppearance
    void service
      .active()
      .then(async (active) => {
        if (disposed) return
        if (!active) {
          setPersonalRef(null)
          setPersonalManifest(null)
          setPersonalError(current?.source === 'personal')
          return
        }
        setPersonalRef(active.ref)
        setPersonalManifest(active.manifest)
        const thumbnail = await service.payload(active.ref, active.manifest.thumbnailId, 'gallery')
        if (disposed) return
        if (!thumbnail) {
          setPersonalError(true)
          return
        }
        objectUrl = URL.createObjectURL(thumbnail)
        setPersonalThumbnail(objectUrl)
        setPersonalError(false)
      })
      .catch(() => {
        if (!disposed) setPersonalError(true)
      })
    return () => {
      disposed = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [current, personalRetry, session.personalAppearance])
  const apply = async (ref: AppearanceRef | null) => {
    setBusy(true)
    setError('')
    try {
      await session.data.update(
        { collection: 'members', id: session.me.uid },
        {
          appearanceRef: ref ?? DELETE_FIELD,
          updatedAt: SERVER_TIME,
        },
      )
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not apply appearance.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <dialog
      ref={dialogRef}
      aria-label="Appearance gallery"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      className="m-auto max-h-[min(36rem,calc(var(--gather-page-height)-1rem))] w-[min(42rem,calc(100vw-1rem))] max-w-none overflow-hidden rounded-2xl border border-white/15 bg-(--surface) p-0 text-(--text) shadow-xl backdrop:bg-black/70"
    >
      <section className="flex max-h-[min(36rem,calc(var(--gather-page-height)-1rem))] w-full flex-col overflow-hidden">
        <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <h2 className="font-semibold">Appearance gallery</h2>
          <button type="button" aria-label="Close gallery" title="Close gallery" onClick={onClose}>
            ×
          </button>
        </header>
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="grid auto-rows-min grid-cols-2 gap-2 p-3">
            {(personalRef || current?.source === 'personal') && (
              <button
                type="button"
                aria-label="Preview my appearance"
                aria-pressed={selectedId === 'personal'}
                className="flex flex-col items-center gap-2 rounded-xl border border-white/15 bg-white/5 p-3 aria-pressed:border-sky-300"
                onClick={() => {
                  setSelectedId('personal')
                  if (!personalThumbnail) {
                    setPersonalThumbnail(null)
                    setPersonalRetry((value) => value + 1)
                  }
                }}
              >
                {personalThumbnail ? (
                  <img src={personalThumbnail} alt="" className="h-20 w-20 object-contain" />
                ) : (
                  <span className="h-20 w-20 rounded-lg bg-white/10" />
                )}
                <span className="truncate text-sm">My appearance</span>
              </button>
            )}
            {items.map(({ manifest, thumbnailUrl }) => (
              <button
                key={`${manifest.packageId}/${manifest.versionId}`}
                type="button"
                aria-label={`Preview ${manifest.name ?? manifest.packageId} ${manifest.versionId}`}
                aria-pressed={selectedId === officialAppearanceKey(manifest)}
                className="flex flex-col items-center gap-2 rounded-xl border border-white/15 bg-white/5 p-3 aria-pressed:border-sky-300"
                onClick={() => setSelectedId(officialAppearanceKey(manifest))}
              >
                {thumbnailUrl ? (
                  <img
                    src={thumbnailUrl}
                    alt=""
                    loading="lazy"
                    className="h-20 w-20 object-contain"
                  />
                ) : (
                  <span className="h-20 w-20 rounded-lg bg-white/10" />
                )}
                <span className="truncate text-sm">{manifest.name ?? manifest.packageId}</span>
              </button>
            ))}
          </div>
          <aside
            className="space-y-3 border-t border-white/10 p-4 sm:border-t-0 sm:border-l"
            aria-label="Appearance details"
          >
            {selectedId === 'personal' && (personalRef || current?.source === 'personal') ? (
              <>
                {personalManifest && personalRef && (
                  <AppearanceGalleryPreview
                    manifest={personalManifest}
                    appearanceRef={personalRef}
                    session={session}
                    assets={assets}
                    fallbackAssets={fallbackAssets}
                    extraFrames={extraFrames}
                  />
                )}
                <h3 className="font-medium">My appearance</h3>
                <p className="text-sm opacity-70">
                  {personalManifest
                    ? `${personalManifest.packageId} · ${personalManifest.versionId} · ${personalManifest.style}`
                    : personalError
                      ? 'Package unavailable'
                      : 'Checking package…'}
                </p>
                {personalError && (
                  <p role="status" className="text-xs text-rose-300">
                    Thumbnail unavailable. Select the card to retry.
                  </p>
                )}
                {personalRef &&
                  (current?.source !== 'personal' ||
                    current.packageId !== personalRef.packageId ||
                    current.versionId !== personalRef.versionId) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void apply(personalRef)}
                      className="rounded-lg bg-sky-400 px-3 py-2 text-sm text-slate-950 disabled:opacity-40"
                    >
                      Apply my appearance
                    </button>
                  )}
              </>
            ) : selected ? (
              <>
                <AppearanceGalleryPreview
                  manifest={selected.manifest}
                  appearanceRef={{
                    source: 'official',
                    packageId: selected.manifest.packageId,
                    versionId: selected.manifest.versionId,
                  }}
                  session={session}
                  assets={assets}
                  fallbackAssets={fallbackAssets}
                  extraFrames={extraFrames}
                />
                <h3 className="font-medium">
                  {selected.manifest.name ?? selected.manifest.packageId}
                </h3>
                <p className="text-sm opacity-70">
                  Version {selected.manifest.versionId} · {selected.manifest.style} · four
                  directions
                </p>
                <button
                  type="button"
                  disabled={
                    busy ||
                    (current?.source === 'official' &&
                      current.packageId === selected.manifest.packageId &&
                      current.versionId === selected.manifest.versionId)
                  }
                  onClick={() =>
                    void apply({
                      source: 'official',
                      packageId: selected.manifest.packageId,
                      versionId: selected.manifest.versionId,
                    })
                  }
                  className="rounded-lg bg-sky-400 px-3 py-2 text-sm text-slate-950 disabled:opacity-40"
                >
                  Apply appearance
                </button>
              </>
            ) : (
              <p className="text-sm opacity-70">Select an appearance.</p>
            )}
            <button
              type="button"
              disabled={busy || !current}
              onClick={() => void apply(null)}
              className="block rounded-lg bg-white/10 px-3 py-2 text-sm disabled:opacity-40"
            >
              {session.me.avatar.assetId ||
              session.me.avatar.customImageUrl ||
              session.me.avatar.actionAssetId
                ? 'Use original avatar'
                : 'Use default'}
            </button>
            {session.personalAppearance && (
              <div className="space-y-2 border-t border-white/10 pt-3 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={extraFrames}
                    onChange={(event) => {
                      try {
                        session.personalAppearance?.setUseExtraFrames(event.target.checked)
                        setExtraFrames(event.target.checked)
                      } catch (cause) {
                        setError(
                          cause instanceof Error ? cause.message : 'Could not update frame mode.',
                        )
                      }
                    }}
                  />
                  Use extra animation frames
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={cacheEnabled}
                    disabled={busy}
                    onChange={(event) => {
                      const enabled = event.target.checked
                      setBusy(true)
                      setError('')
                      setCacheStatus('')
                      void session.personalAppearance
                        ?.setCacheEnabled(enabled)
                        .then(() => {
                          setCacheEnabled(enabled)
                          void session.personalAppearance?.cacheUsageBytes().then(setCacheBytes)
                          setCacheStatus(
                            enabled
                              ? 'Device cache enabled.'
                              : 'Device cache disabled and cleared.',
                          )
                        })
                        .catch((cause: unknown) => {
                          setError(
                            cause instanceof Error
                              ? cause.message
                              : 'Could not update cache settings.',
                          )
                        })
                        .finally(() => setBusy(false))
                    }}
                  />
                  Cache personal appearances on this device
                </label>
                <button
                  type="button"
                  disabled={busy}
                  className="rounded-lg bg-white/10 px-3 py-2 text-sm disabled:opacity-40"
                  onClick={() => {
                    setBusy(true)
                    setError('')
                    setCacheStatus('')
                    void session.personalAppearance
                      ?.clearCache()
                      .then(() => {
                        setCacheBytes(0)
                        setCacheStatus('Personal appearance cache cleared.')
                      })
                      .catch((cause: unknown) => {
                        setError(
                          cause instanceof Error ? cause.message : 'Could not clear the cache.',
                        )
                      })
                      .finally(() => setBusy(false))
                  }}
                >
                  Clear personal appearance cache
                </button>
                {cacheBytes !== null && (
                  <p className="text-xs opacity-70">
                    Personal images stored here: about {Math.ceil(cacheBytes / 1024)} KiB. Displayed
                    images may remain until the character changes.
                  </p>
                )}
                {cacheStatus && (
                  <p role="status" className="text-xs text-emerald-300">
                    {cacheStatus}
                  </p>
                )}
              </div>
            )}
            {error && (
              <p role="alert" className="text-sm text-rose-300">
                {error}
              </p>
            )}
          </aside>
        </div>
      </section>
    </dialog>
  )
}

export { AppearanceGallery }

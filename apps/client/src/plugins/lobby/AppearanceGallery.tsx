import { useEffect, useRef, useState } from 'react'
import { SERVER_TIME, type KernelContext, type SessionPort } from '@/kernel/sdk.ts'
import type { AppearanceRef } from '@/shared/assets/appearance-package.dto.ts'
import {
  officialAppearanceKey,
  validOfficialAppearances,
} from '@/shared/assets/official-appearance.catalog.ts'
import { AppearanceGalleryCards, type GalleryItem } from './AppearanceGalleryCards.tsx'
import { AppearanceGalleryDetails } from './AppearanceGalleryDetails.tsx'
import { personalKey, useGalleryPersonal } from './appearance-gallery-personal.hook.ts'

const dialogStyle =
  'm-auto max-h-[min(36rem,calc(var(--gather-page-height)-1rem))] w-[min(42rem,calc(100vw-1rem))] max-w-none overflow-hidden rounded-2xl border border-white/15 bg-(--surface) p-0 text-(--text) shadow-xl backdrop:bg-black/70'

const galleryItems = (ctx: KernelContext): GalleryItem[] => {
  const skin = ctx.host.getState().skins[ctx.host.getState().skinId]
  const fallback = ctx.host.getState().skins.default
  const catalog = skin?.lobby.appearancePackages ?? fallback?.lobby.appearancePackages ?? {}
  const assets = skin?.lobby.appearanceAssets ?? fallback?.lobby.appearanceAssets ?? {}
  return Object.values(validOfficialAppearances(catalog))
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
}

const initialSelection = (session: SessionPort, items: readonly GalleryItem[]): string => {
  const ref = session.me.appearanceRef
  if (ref?.source === 'personal') return personalKey(ref)
  if (ref?.source === 'official') return officialAppearanceKey(ref)
  return items[0] ? officialAppearanceKey(items[0].manifest) : ''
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
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => {
      if (dialog?.open) dialog.close()
      if (opener?.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])
  const state = ctx.host.getState()
  const skin = state.skins[state.skinId]
  const fallback = state.skins.default
  const assets = skin?.lobby.appearanceAssets ?? fallback?.lobby.appearanceAssets ?? {}
  const fallbackAssets = skin?.lobby.manifest.assets ?? fallback?.lobby.manifest.assets ?? {}
  const items = galleryItems(ctx)
  const [selectedId, setSelectedId] = useState(() => initialSelection(session, items))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [extraFrames, setExtraFrames] = useState(
    session.personalAppearance?.useExtraFrames() ?? false,
  )
  const personal = useGalleryPersonal(session)
  const selected = items.find((item) => officialAppearanceKey(item.manifest) === selectedId)
  const selectedPersonal = personal.items.find((item) => item.key === selectedId) ?? null
  const apply = async (ref: AppearanceRef) => {
    setBusy(true)
    setError('')
    try {
      await session.data.update(
        { collection: 'members', id: session.me.uid },
        { appearanceRef: ref, updatedAt: SERVER_TIME },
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
      className={dialogStyle}
    >
      <section className="flex max-h-[min(36rem,calc(var(--gather-page-height)-1rem))] w-full flex-col overflow-hidden">
        <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <h2 className="font-semibold">Appearance gallery</h2>
          <button type="button" aria-label="Close gallery" title="Close gallery" onClick={onClose}>
            ×
          </button>
        </header>
        {personal.migrationError && (
          <p role="status" className="px-4 py-2 text-xs text-rose-300">
            An original appearance could not be added to Gallery. {personal.migrationError}
          </p>
        )}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <AppearanceGalleryCards
            items={items}
            selectedId={selectedId}
            personalItems={personal.items}
            onSelect={(id) => {
              setSelectedId(id)
              if (personal.items.find((item) => item.key === id)?.error) personal.retryLoad()
            }}
          />
          <AppearanceGalleryDetails
            selectedId={selectedId}
            selected={selected}
            personalItem={selectedPersonal}
            session={session}
            assets={assets}
            fallbackAssets={fallbackAssets}
            extraFrames={extraFrames}
            busy={busy}
            error={error}
            onApply={(ref) => void apply(ref)}
            onExtraFramesChange={setExtraFrames}
          />
        </div>
      </section>
    </dialog>
  )
}

export { AppearanceGallery }

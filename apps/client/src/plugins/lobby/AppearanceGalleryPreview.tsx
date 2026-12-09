import { useEffect, useRef, useState } from 'react'
import type { SessionPort } from '@/kernel/sdk.ts'
import type { AppearanceManifest, AppearanceRef } from '@/shared/assets/appearance-package.dto.ts'
import { selectAppearanceFrame } from '@/shared/assets/appearance-timeline.helper.ts'
import type { AssetSource } from '@/shared/assets/manifest.dto.ts'

const ACTIONS = ['idle', 'walk', 'run', 'sit', 'typing', 'interact', 'farm', 'celebrate'] as const
const FACINGS = ['down', 'up', 'right', 'left'] as const

const useGalleryImage = (
  manifest: AppearanceManifest,
  appearanceRef: AppearanceRef,
  session: SessionPort,
  assets: Readonly<Record<string, AssetSource>>,
  fallbackAssets: Readonly<Record<string, AssetSource>>,
  payloadId: string | null,
  loadKey: string | null,
) => {
  const [loaded, setLoaded] = useState<{ key: string; image: HTMLImageElement } | null>(null)
  const [failedKey, setFailedKey] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!payloadId || !loadKey) return
    const payload = manifest.payloads.find((item) => item.id === payloadId)
    if (!payload) return
    let disposed = false
    let objectUrl: string | null = null
    const image = new Image()
    image.onload = () => {
      if (!disposed) setLoaded({ key: loadKey, image })
    }
    image.onerror = () => {
      if (!disposed) setFailedKey(loadKey)
    }
    const load = async () => {
      let url: string | null = null
      if (appearanceRef.source === 'personal') {
        const blob = await session.personalAppearance?.payload(appearanceRef, payloadId, 'gallery')
        if (blob) {
          objectUrl = URL.createObjectURL(blob)
          url = objectUrl
        }
      } else if (payload.assetKey) {
        url = assets[payload.assetKey]?.url ?? fallbackAssets[payload.assetKey]?.url ?? null
      }
      if (disposed) return
      if (url) image.src = url
      else setFailedKey(loadKey)
    }
    void load().catch(() => {
      if (!disposed) setFailedKey(loadKey)
    })
    return () => {
      disposed = true
      image.onload = null
      image.onerror = null
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [
    appearanceRef,
    assets,
    fallbackAssets,
    loadKey,
    manifest,
    payloadId,
    retry,
    session.personalAppearance,
  ])
  const retryLoad = () => {
    setFailedKey(null)
    setRetry((value) => value + 1)
  }
  return { loaded, failedKey, retryLoad }
}

const AppearanceGalleryPreview = ({
  manifest,
  appearanceRef,
  session,
  assets,
  fallbackAssets,
  extraFrames,
}: {
  manifest: AppearanceManifest
  appearanceRef: AppearanceRef
  session: SessionPort
  assets: Readonly<Record<string, AssetSource>>
  fallbackAssets: Readonly<Record<string, AssetSource>>
  extraFrames: boolean
}) => {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [facing, setFacing] = useState<(typeof FACINGS)[number]>('down')
  const [action, setAction] = useState<(typeof ACTIONS)[number]>('idle')
  const [elapsed, setElapsed] = useState(0)
  const selectedAction = manifest.clips[action] ? action : 'idle'
  useEffect(() => {
    const started = Date.now()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') setElapsed(Date.now() - started)
    }, 60)
    return () => window.clearInterval(timer)
  }, [manifest, selectedAction, facing])
  const selected = selectAppearanceFrame(manifest, selectedAction, facing, elapsed, extraFrames)
  const payloadId = selected?.frame.payloadId ?? null
  const loadKey =
    payloadId && appearanceRef.source !== 'default'
      ? `${appearanceRef.source}/${appearanceRef.source === 'personal' ? appearanceRef.ownerUid : ''}/${appearanceRef.packageId}/${appearanceRef.versionId}/${payloadId}`
      : null
  const { loaded, failedKey, retryLoad } = useGalleryImage(
    manifest,
    appearanceRef,
    session,
    assets,
    fallbackAssets,
    payloadId,
    loadKey,
  )
  useEffect(() => {
    const surface = canvas.current
    if (!surface) return
    const context = surface.getContext('2d')
    if (!context) return
    if (!selected || loaded?.key !== loadKey) {
      context.clearRect(0, 0, surface.width, surface.height)
      return
    }
    const { frame, mirrored } = selected
    surface.width = frame.sourceSize.w
    surface.height = frame.sourceSize.h
    context.clearRect(0, 0, surface.width, surface.height)
    context.imageSmoothingEnabled = manifest.style === 'smooth'
    if (mirrored) {
      context.translate(surface.width, 0)
      context.scale(-1, 1)
    }
    context.drawImage(
      loaded.image,
      frame.cropRect.x,
      frame.cropRect.y,
      frame.cropRect.w,
      frame.cropRect.h,
      frame.sourceOffset.x,
      frame.sourceOffset.y,
      frame.cropRect.w,
      frame.cropRect.h,
    )
  }, [loaded, loadKey, manifest.style, selected])
  return (
    <div className="space-y-2" aria-label="Appearance playback preview">
      <div className="flex h-32 items-center justify-center rounded-lg bg-black/15">
        <canvas
          ref={canvas}
          aria-label={`${selectedAction} facing ${facing} preview`}
          style={{
            width: Math.min(112, (112 * manifest.canvasSize.w) / manifest.canvasSize.h),
            height: Math.min(112, (112 * manifest.canvasSize.h) / manifest.canvasSize.w),
            imageRendering: manifest.style === 'pixel' ? 'pixelated' : 'auto',
          }}
        />
      </div>
      {loaded?.key !== loadKey && failedKey !== loadKey && (
        <p role="status" className="text-xs opacity-70">
          Loading preview…
        </p>
      )}
      {failedKey === loadKey && (
        <p role="status" className="text-xs text-rose-300">
          This direction could not load.{' '}
          <button type="button" className="underline" onClick={retryLoad}>
            Retry
          </button>
        </p>
      )}
      <div className="flex gap-1" role="group" aria-label="Preview direction">
        {FACINGS.map((direction) => (
          <button
            key={direction}
            type="button"
            aria-label={`Preview ${direction}`}
            aria-pressed={direction === facing}
            title={direction}
            onClick={() => setFacing(direction)}
            className="rounded-lg border border-white/15 px-2 py-1 text-xs aria-pressed:border-sky-300"
          >
            {direction === 'down'
              ? '↓'
              : direction === 'up'
                ? '↑'
                : direction === 'left'
                  ? '←'
                  : '→'}
          </button>
        ))}
        <select
          aria-label="Preview action"
          value={selectedAction}
          onChange={(event) => setAction(event.target.value as (typeof ACTIONS)[number])}
          className="ml-auto rounded-lg bg-white/10 px-2 py-1 text-xs"
        >
          {ACTIONS.filter((item) => manifest.clips[item]).map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </div>
      {selected?.actionId !== selectedAction && (
        <p className="text-xs opacity-70">Showing {selected?.actionId ?? 'default'} fallback.</p>
      )}
    </div>
  )
}

export { AppearanceGalleryPreview }

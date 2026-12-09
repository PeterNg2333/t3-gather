import { useEffect, useState } from 'react'
import type { SessionPort } from '@/kernel/sdk.ts'

const useGalleryCache = (session: SessionPort) => {
  const service = session.personalAppearance
  const [enabled, setEnabled] = useState(service?.cacheEnabled() ?? false)
  const [bytes, setBytes] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  useEffect(() => {
    if (!service) return
    let disposed = false
    void service.cacheUsageBytes().then((value) => {
      if (!disposed) setBytes(value)
    })
    return () => {
      disposed = true
    }
  }, [service])
  const toggle = async (value: boolean) => {
    if (!service) return
    setBusy(true)
    setError('')
    setStatus('')
    try {
      await service.setCacheEnabled(value)
      setEnabled(value)
      void service.cacheUsageBytes().then(setBytes)
      setStatus(value ? 'Device cache enabled.' : 'Device cache disabled and cleared.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update cache settings.')
    } finally {
      setBusy(false)
    }
  }
  const clear = async () => {
    if (!service) return
    setBusy(true)
    setError('')
    setStatus('')
    try {
      await service.clearCache()
      setBytes(0)
      setStatus('Personal appearance cache cleared.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not clear the cache.')
    } finally {
      setBusy(false)
    }
  }
  return { enabled, bytes, busy, error, status, setError, toggle, clear }
}

const AppearanceGalleryCache = ({
  session,
  extraFrames,
  onExtraFramesChange,
}: {
  session: SessionPort
  extraFrames: boolean
  onExtraFramesChange(value: boolean): void
}) => {
  const cache = useGalleryCache(session)
  if (!session.personalAppearance) return null
  return (
    <div className="space-y-2 border-t border-white/10 pt-3 text-sm">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={extraFrames}
          onChange={(event) => {
            try {
              session.personalAppearance?.setUseExtraFrames(event.target.checked)
              onExtraFramesChange(event.target.checked)
            } catch (cause) {
              cache.setError(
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
          checked={cache.enabled}
          disabled={cache.busy}
          onChange={(event) => void cache.toggle(event.target.checked)}
        />
        Cache personal appearances on this device
      </label>
      <button
        type="button"
        disabled={cache.busy}
        className="rounded-lg bg-white/10 px-3 py-2 text-sm disabled:opacity-40"
        onClick={() => void cache.clear()}
      >
        Clear personal appearance cache
      </button>
      {cache.bytes !== null && (
        <p className="text-xs opacity-70">
          Personal images stored here: about {Math.ceil(cache.bytes / 1024)} KiB. Displayed images
          may remain until the character changes.
        </p>
      )}
      {cache.status && (
        <p role="status" className="text-xs text-emerald-300">
          {cache.status}
        </p>
      )}
      {cache.error && (
        <p role="alert" className="text-sm text-rose-300">
          {cache.error}
        </p>
      )}
    </div>
  )
}

export { AppearanceGalleryCache }

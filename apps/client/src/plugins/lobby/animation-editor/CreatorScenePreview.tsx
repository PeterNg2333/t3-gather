import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Layers2 } from 'lucide-react'
import type { KernelContext } from '@/kernel/sdk.ts'
import type { LobbyService } from '../lobby.service.ts'
import { creatorScenePlacement } from './creator-scene.helper.ts'
import type { CreatorSceneHandle, CreatorSceneInput } from './creator-scene.mount.ts'

const CreatorScenePreview = ({
  ctx,
  lobby,
  input,
  onHeightTiles,
  onBehindObject,
  status,
}: {
  ctx: KernelContext
  lobby: LobbyService
  input: CreatorSceneInput
  onHeightTiles(value: number): void
  onBehindObject(value: boolean): void
  status: string
}) => {
  const container = useRef<HTMLDivElement>(null)
  const mounted = useRef<CreatorSceneHandle | null>(null)
  const latestInput = useRef(input)
  const skinId = useSyncExternalStore(ctx.host.subscribe, () => ctx.host.getState().skinId)
  const layoutRevision = useSyncExternalStore(lobby.subscribe, () => lobby.get().layoutRevision)
  const [retry, setRetry] = useState(0)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const target = creatorScenePlacement(lobby.world, input.behindObject).targetAsset

  useEffect(() => {
    let active = true
    let handle: CreatorSceneHandle | null = null
    const element = container.current
    if (!element) return
    setReady(false)
    setError('')
    void import('./creator-scene.mount.ts')
      .then(({ mountCreatorScene }) => {
        if (!active) return
        handle = mountCreatorScene(
          element,
          ctx,
          lobby,
          latestInput.current,
          () => {
            if (active) setReady(true)
          },
          (message) => {
            if (active) setError(message)
          },
        )
        mounted.current = handle
      })
      .catch((cause: unknown) => {
        if (active)
          setError(cause instanceof Error ? cause.message : 'Could not start the office preview.')
      })
    return () => {
      active = false
      mounted.current = null
      handle?.destroy()
    }
  }, [ctx, lobby, skinId, layoutRevision, retry])

  useEffect(() => {
    latestInput.current = input
    mounted.current?.update(input)
  }, [input])

  return (
    <section
      aria-label="Phaser scene preview"
      className="w-full space-y-2 rounded-xl border border-white/10 bg-white/5 p-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span>Current office · {skinId}</span>
        <button
          type="button"
          className={`inline-flex size-9 items-center justify-center rounded-lg border ${input.behindObject ? 'border-sky-300 bg-sky-400/20' : 'border-white/15 bg-white/5'}`}
          aria-label={
            input.behindObject ? 'Place avatar in front of object' : 'Place avatar behind object'
          }
          title={input.behindObject ? 'Behind object' : 'In front of object'}
          aria-pressed={input.behindObject}
          disabled={!target}
          onClick={() => onBehindObject(!input.behindObject)}
        >
          <Layers2 size={16} aria-hidden />
        </button>
      </div>
      <div className="flex justify-center">
        <div
          ref={container}
          aria-label="Office scene canvas"
          className="relative aspect-[10/7] w-full max-w-80 overflow-hidden rounded-lg bg-slate-950"
        >
          {!ready && !error && (
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs">
              Loading office scene…
            </span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2 text-xs">
        <label htmlFor="creator-preview-height" className="shrink-0">
          Height {input.heightTiles.toFixed(1)} tiles
        </label>
        <input
          id="creator-preview-height"
          type="range"
          min={0.5}
          max={2}
          step={0.1}
          value={input.heightTiles}
          onChange={(event) => onHeightTiles(Number(event.target.value))}
          className="min-w-0 flex-1 accent-sky-400"
        />
      </div>
      <p role="status" className="text-xs">
        {status} · {target ? `${target} depth` : 'no foreground object'}
      </p>
      {error && (
        <div role="alert" className="flex items-center justify-between gap-2 text-xs text-rose-300">
          <span>{error}</span>
          <button
            type="button"
            className="rounded bg-white/10 px-2 py-1"
            onClick={() => setRetry((value) => value + 1)}
          >
            Retry
          </button>
        </div>
      )}
    </section>
  )
}

export { CreatorScenePreview }

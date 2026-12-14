import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { KernelContext } from '@/kernel/sdk.ts'
import type { LobbyService } from '../lobby.service.ts'
import { useDraftBody } from './creator-body.hook.ts'
import type { LiveDraft } from './creator-draft.hook.ts'
import { creatorScenePlacement } from './creator-scene.helper.ts'
import type { CreatorSceneHandle, CreatorSceneInput } from './creator-scene.mount.ts'

const useCreatorScene = (
  ctx: KernelContext,
  lobby: LobbyService,
  frameInput: Omit<CreatorSceneInput, 'body'>,
  draft: LiveDraft,
) => {
  const body = useDraftBody(draft)
  const input = useMemo(() => ({ ...frameInput, body }), [frameInput, body])
  const container = useRef<HTMLDivElement>(null)
  const mounted = useRef<CreatorSceneHandle | null>(null)
  const latestInput = useRef(input)
  const skinId = useSyncExternalStore(ctx.host.subscribe, () => ctx.host.getState().skinId)
  const layoutRevision = useSyncExternalStore(lobby.subscribe, () => lobby.get().layoutRevision)
  const [attempt, setAttempt] = useState(0)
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
  }, [ctx, lobby, skinId, layoutRevision, attempt])

  useEffect(() => {
    latestInput.current = input
    mounted.current?.update(input)
  }, [input])

  const retry = () => setAttempt((value) => value + 1)
  return { container, skinId, target, ready, error, retry }
}

export { useCreatorScene }

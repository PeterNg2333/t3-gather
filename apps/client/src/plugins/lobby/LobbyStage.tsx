import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { Dispose, KernelContext } from '@/kernel/sdk.ts'
import type { LobbyService } from './lobby.service.ts'
import { describeLobby } from './lobby.helper.ts'

const LobbyStage = ({ ctx, lobby }: { ctx: KernelContext; lobby: LobbyService }) => {
  const container = useRef<HTMLDivElement>(null)
  const status = useRef<HTMLOutputElement>(null)
  const waypoint = useRef<HTMLParagraphElement>(null)
  const layoutRevision = useSyncExternalStore(lobby.subscribe, () => lobby.get().layoutRevision)
  useEffect(() => {
    let disposed = false
    let unmount: Dispose | null = null
    const element = container.current
    if (!element) return
    void import('./lobby.mount.ts')
      .then(({ mountLobby }) => {
        if (!disposed) unmount = mountLobby(element, ctx, lobby)
      })
      .catch((error: Error) => ctx.host.toast(`Office: ${error.message}`, { tone: 'error' }))
    const stopState = lobby.subscribe((state) => {
      const { motion } = state
      if (!motion) return
      element.dataset.playerX = motion.px.toFixed(2)
      element.dataset.playerY = motion.py.toFixed(2)
      element.dataset.frozen = String(state.frozen)
      element.dataset.lastHit = state.lastHit ?? ''
      element.dataset.hitCount = String(state.hitCount)
      element.dataset.mode = state.projectile ?? 'move'
      element.dataset.routeTarget = state.routeTarget
        ? `${state.routeTarget.x},${state.routeTarget.y}`
        : ''
      element.dataset.interaction = state.interaction ?? ''
      element.dataset.players = state.entities.map((entity) => entity.id).join(',')
      if (status.current) {
        status.current.textContent = describeLobby(state)
      }
      if (waypoint.current) {
        const target = state.entities.find((entity) => entity.id === state.locateUid)
        waypoint.current.textContent = target
          ? `${target.label}: ${Math.round(target.motion.px)}, ${Math.round(target.motion.py)}`
          : ''
      }
    })
    return () => {
      disposed = true
      stopState()
      unmount?.()
    }
  }, [ctx, lobby, layoutRevision])
  return (
    <div className="relative h-full w-full">
      <div ref={container} aria-label="Office floor" className="absolute inset-0" />
      <div className="pointer-events-none absolute bottom-3 left-3 rounded-xl bg-black/65 px-3 py-2 text-xs text-white">
        <output ref={status} aria-label="Office status">
          Loading office…
        </output>
        <p ref={waypoint} aria-label="Located teammate" />
      </div>
    </div>
  )
}

export { LobbyStage }

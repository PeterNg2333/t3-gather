import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { Dispose, KernelContext } from '@/kernel/sdk.ts'
import { mountBackgroundScene } from '@/engine/background-scene.helper.ts'
import type { LobbyService } from './lobby.service.ts'
import { LobbyGames } from './LobbyGames.tsx'
import { describeLobby } from './lobby.helper.ts'
import { arenaFrameLabel } from '@/shared/lobby/arena/arena-life.helper.ts'

const ABOVE_CHAT = 'bottom-[max(78px,calc(70px+env(safe-area-inset-bottom)))]'
const OFFICE_EDGE =
  'pointer-events-none absolute inset-x-3 flex items-center justify-between gap-2 text-xs text-white ' +
  ABOVE_CHAT +
  ' [@media(width<=400px),(height<=225px)]:bottom-[max(66px,calc(58px+env(safe-area-inset-bottom)))]' +
  ' @6xl:bottom-[max(18px,calc(6px+env(safe-area-inset-bottom)))]'
const OFFICE_INFO =
  'min-w-0 max-w-1/2 rounded-xl bg-black/65 px-1.5 py-1 text-[10px] wrap-anywhere @[360px]:py-2 @[360px]:text-[11px] @[440px]:max-w-[calc(50%-24px)] @[440px]:px-3 @[440px]:text-xs @[620px]:max-w-[min(42%,24rem)] @6xl:max-w-[min(26rem,calc(50%-380px))]'
const COMPUTER_PANEL =
  'absolute right-3 flex max-w-[min(18rem,calc(100%-140px))] items-center gap-3 rounded-xl border border-white/20 bg-(--surface) px-3 py-2 text-sm text-(--text) shadow-xl'
const LobbyStage = ({
  ctx,
  lobby,
  inArena,
}: {
  ctx: KernelContext
  lobby: LobbyService
  inArena: boolean
}) => {
  const container = useRef<HTMLDivElement>(null)
  const status = useRef<HTMLOutputElement>(null)
  const waypoint = useRef<HTMLParagraphElement>(null)
  const arenaPlayers = useRef<HTMLOutputElement>(null)
  const farmingPlayers = useRef<HTMLOutputElement>(null)
  const layoutRevision = useSyncExternalStore(lobby.subscribe, () => lobby.get().layoutRevision)
  const interfaceId = useSyncExternalStore(lobby.subscribe, () => lobby.get().interfaceId)
  useEffect(() => {
    let disposed = false
    let unmount: Dispose | null = null
    const element = container.current
    if (!element) return
    void import('./lobby.mount.ts')
      .then(({ mountLobby }) => {
        if (!disposed) unmount = mountBackgroundScene(() => mountLobby(element, ctx, lobby))
      })
      .catch((error: Error) => ctx.host.toast(`Office: ${error.message}`, { tone: 'error' }))
    const stopState = lobby.subscribe((state) => {
      const { motion } = state
      if (!motion) return
      element.dataset.playerX = motion.px.toFixed(2)
      element.dataset.playerY = motion.py.toFixed(2)
      element.dataset.frozen = String(state.frozen)
      element.dataset.wet = String(state.wet)
      element.dataset.lastHit = state.lastHit ?? ''
      element.dataset.hitCount = String(state.hitCount)
      element.dataset.arena = String(state.arena.active)
      element.dataset.hp = String(state.arena.hp)
      element.dataset.maxHp = String(state.arena.maxHp)
      element.dataset.mode = state.projectile ?? 'move'
      element.dataset.routeTarget = state.routeTarget
        ? `${state.routeTarget.x},${state.routeTarget.y}`
        : ''
      element.dataset.interaction = state.interaction ?? ''
      element.dataset.players = state.entities.map((entity) => entity.id).join(',')
      if (arenaPlayers.current) {
        const players = state.entities
          .flatMap(({ arena, arenaFrame, label }) => {
            if (!arena) return []
            const status = arenaFrame ? ` · ${arenaFrameLabel(arenaFrame)}` : ''
            return [`${label}: ${arena.hp}/${arena.maxHp} HP${status}`]
          })
          .join(' · ')
        if (arenaPlayers.current.textContent !== players) arenaPlayers.current.textContent = players
      }
      if (farmingPlayers.current) {
        farmingPlayers.current.textContent = state.entities
          .filter((entity) => entity.gameActivity?.gameId === 'qq-farm')
          .map((entity) => `${entity.label} is ${entity.gameActivity!.description} in the garden`)
          .join(' · ')
      }
      if (status.current) {
        const message = describeLobby(state)
        if (status.current.textContent !== message) status.current.textContent = message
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
    <div className="@container relative h-full w-full">
      <div
        ref={container}
        aria-label="Office floor"
        className="absolute inset-0 [&>canvas]:size-full"
      />
      <output ref={arenaPlayers} aria-label="Arena players" className="sr-only" />
      <output ref={farmingPlayers} aria-label="Farming players" className="sr-only" />
      <div className={OFFICE_EDGE}>
        <LobbyGames ctx={ctx} />
        <div
          className={
            interfaceId === 'computer'
              ? 'sr-only'
              : OFFICE_INFO + (inArena ? ' @max-[620px]:sr-only' : '')
          }
        >
          <output ref={status} aria-label="Office status">
            Loading office…
          </output>
          <p ref={waypoint} aria-label="Located teammate" />
        </div>
      </div>
      {interfaceId === 'computer' && (
        <section aria-label="Computer interaction" className={COMPUTER_PANEL + ' ' + ABOVE_CHAT}>
          <span>Computer</span>
          <button
            type="button"
            className="rounded-lg bg-white/10 px-2 py-1"
            onClick={() => lobby.leaveInteraction()}
          >
            Leave
          </button>
        </section>
      )}
    </div>
  )
}

export { LobbyStage }

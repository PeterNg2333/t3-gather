import { useRef, useSyncExternalStore } from 'react'
import { Gamepad2, X } from 'lucide-react'
import type { KernelContext } from '@/kernel/sdk.ts'
import { GameTileArt } from './GameTileArt.tsx'

const LAUNCH_BUTTON =
  'gather-games-launch pointer-events-auto flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-white/30 bg-teal-950/95 px-3.5 text-sm font-semibold text-teal-50 shadow-md transition-colors hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-white'
const GAME_DIALOG =
  'gather-games-dialog pointer-events-auto fixed inset-0 m-auto max-h-[calc(100dvh-24px)] w-[min(440px,calc(100vw-24px))] max-w-none overflow-auto overscroll-contain rounded-2xl border border-white/15 bg-[#10232b]/95 p-0 text-white shadow-xl backdrop:bg-slate-950/40 backdrop:backdrop-blur-[2px]'
const GAME_GRID = 'grid grid-cols-3 gap-1.5 sm:grid-cols-2 sm:gap-2.5'
const GAME_TILE =
  'gather-games-tile flex min-h-[58px] flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border border-white/10 bg-white/[0.07] p-1 text-[11px] leading-tight font-medium transition-colors hover:border-teal-200/50 hover:bg-teal-700/50 focus-visible:outline-2 focus-visible:outline-teal-200 sm:gap-1.5 sm:p-1.5 sm:text-sm'

const LobbyGames = ({ ctx }: { ctx: KernelContext }) => {
  const { host } = ctx
  const dialog = useRef<HTMLDialogElement>(null)
  const games = useSyncExternalStore(
    host.subscribe,
    () => host.getState().games,
    () => host.getState().games,
  )
  const hidden = useSyncExternalStore(
    host.subscribe,
    () => Boolean(host.getState().activeGame),
    () => Boolean(host.getState().activeGame),
  )
  if (hidden) return null
  const entries = Object.values(games)
  return (
    <>
      <button
        type="button"
        aria-label="Play games"
        aria-haspopup="dialog"
        className={LAUNCH_BUTTON}
        onClick={() => dialog.current?.showModal()}
      >
        <Gamepad2 size={21} aria-hidden />
        Games
      </button>
      <dialog
        ref={dialog}
        aria-label="Games"
        className={GAME_DIALOG}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close()
        }}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <div className="p-2 sm:p-3">
          <div className="mb-1.5 flex items-center justify-between pl-2 sm:mb-2">
            <h2 className="text-base font-semibold">Games</h2>
            <button
              type="button"
              aria-label="Close games"
              className="grid size-8 place-items-center rounded-xl text-white/80 hover:bg-white/10 sm:size-10"
              onClick={() => dialog.current?.close()}
            >
              <X size={20} aria-hidden />
            </button>
          </div>
          {entries.length === 0 && <p className="px-2 py-3 text-sm">No games installed yet</p>}
          <div className={GAME_GRID}>
            {entries.map((game) => (
              <button
                key={game.id}
                type="button"
                className={GAME_TILE}
                onClick={() => {
                  dialog.current?.close()
                  host.launchGame(game.id, game.defaultRoomId)
                }}
              >
                <GameTileArt thumbnail={game.thumbnail} icon={game.icon} />
                <span className="max-w-full truncate px-0.5">{game.name}</span>
              </button>
            ))}
          </div>
        </div>
      </dialog>
    </>
  )
}

export { LobbyGames }

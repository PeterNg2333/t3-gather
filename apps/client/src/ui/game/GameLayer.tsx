import { DoorOpen } from 'lucide-react'
import { ErrorBoundary } from '@/ui/ErrorBoundary.tsx'
import { useHostState, useReadable, useShell } from '@/ui/shell.hooks.ts'
import { GameNotice, GameSurface } from './GameSurface.tsx'

const GameLayer = () => {
  const { kernel } = useShell()
  const active = useHostState((state) => state.activeGame)
  const games = useHostState((state) => state.games)
  const team = useReadable(kernel.team)
  const game = active ? games[active.gameId] : undefined

  if (!active || !game) {
    return null
  }
  const visited = team.find((teammate) => teammate.uid === active.playerId)
  const sessionKey = `${active.gameId}/${active.roomId}/${active.playerId ?? ''}`

  return (
    <section
      aria-label={game.name}
      className="absolute inset-x-3 top-3 bottom-[84px] z-30 flex flex-col overflow-hidden rounded-2xl bg-[#0f1222] shadow-2xl ring-1 ring-white/10"
    >
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-white/10 bg-[#1c2035] px-3 text-white">
        <span aria-hidden className="text-xl">
          {game.icon}
        </span>
        <h2 className="text-sm font-semibold">{game.name}</h2>
        <span className="truncate text-xs text-white/55">
          {active.playerId
            ? `Visiting ${visited?.displayName ?? 'a teammate'}`
            : `Room ${active.roomId}`}
        </span>
        <button
          type="button"
          onClick={() => kernel.host.exitGame()}
          className="ml-auto flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-sm font-medium hover:bg-white/20"
        >
          <DoorOpen aria-hidden size={16} />
          Exit game
        </button>
      </header>
      <ErrorBoundary
        key={sessionKey}
        fallback={(error) => (
          <div className="relative flex-1">
            <GameNotice text={`${game.name} crashed: ${error.message}`} />
          </div>
        )}
      >
        <GameSurface game={game} active={active} />
      </ErrorBoundary>
    </section>
  )
}

export { GameLayer }

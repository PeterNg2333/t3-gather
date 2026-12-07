import { DoorOpen } from 'lucide-react'
import { ErrorBoundary } from '@/ui/ErrorBoundary.tsx'
import { useHostState, useShell } from '@/ui/shell.hooks.ts'
import { GameNotice, GameSurface } from './GameSurface.tsx'

const GameLayer = () => {
  const { kernel } = useShell()
  const active = useHostState((state) => state.activeGame)
  const games = useHostState((state) => state.games)
  const game = active ? games[active.gameId] : undefined

  if (!active || !game) {
    return null
  }
  const sessionKey = `${active.gameId}/${active.roomId}/${active.playerId ?? ''}`

  return (
    <section
      aria-label={game.name}
      className="absolute inset-x-2 top-2 bottom-20 z-30 flex flex-col overflow-hidden rounded-2xl bg-(--surface) shadow-2xl ring-1 ring-white/10"
    >
      <header className="flex h-8 shrink-0 items-center gap-2 border-b border-white/10 px-3 text-(--text)">
        <span aria-hidden className="text-lg">
          {game.icon}
        </span>
        <h2 className="truncate text-sm font-semibold">{game.name}</h2>
        <button
          type="button"
          aria-label="Exit game"
          title="Exit game"
          onClick={() => kernel.host.exitGame()}
          className="ml-auto flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-sm font-medium hover:bg-white/20"
        >
          <DoorOpen aria-hidden size={16} />
          <span className="hidden sm:inline">Exit game</span>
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

import { useSyncExternalStore } from 'react'
import type { KernelContext } from '@/kernel/sdk.ts'
import { launchCardHallGame, resolveCardHallGames } from './card-hall.helper.ts'
import { GameTileArt } from './GameTileArt.tsx'

interface CardHallDialogProps {
  ctx: KernelContext
  gameIds: readonly string[]
}

const CHOICE_GRID = 'grid grid-cols-1 gap-2.5 sm:grid-cols-2'
const CHOICE_CARD =
  'flex flex-col items-center gap-2 overflow-hidden rounded-xl border border-white/15 bg-white/[0.07] p-2 text-sm font-semibold text-(--text) transition-colors hover:border-amber-200/60 hover:bg-white/[0.14] focus-visible:outline-2 focus-visible:outline-(--accent)'

const CardHallDialog = ({ ctx, gameIds }: CardHallDialogProps) => {
  const { host } = ctx
  const games = useSyncExternalStore(
    host.subscribe,
    () => host.getState().games,
    () => host.getState().games,
  )
  const choices = resolveCardHallGames(games, gameIds)
  if (choices.length === 0) {
    return <p className="text-sm opacity-80">No card games are available right now.</p>
  }
  return (
    <div className="space-y-3">
      <p className="text-sm opacity-80">Choose a card game to play.</p>
      <div className={CHOICE_GRID}>
        {choices.map((game) => (
          <button
            key={game.id}
            type="button"
            className={CHOICE_CARD}
            onClick={() => launchCardHallGame(host, game)}
          >
            <GameTileArt thumbnail={game.thumbnail} icon={game.icon} compact={false} />
            <span className="max-w-full truncate px-1">{game.name}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export { CardHallDialog }

import { Gamepad2 } from 'lucide-react'
import { useHostState, useShell } from '@/ui/shell.hooks.ts'
import { DockMenu, DockMenuItem } from './DockMenu.tsx'

const GamesMenu = () => {
  const { host } = useShell().kernel
  const games = Object.values(useHostState((state) => state.games))

  return (
    <DockMenu anchor="games" label="Games" icon={Gamepad2}>
      {(menuId) =>
        games.length === 0 ? (
          <p className="px-2.5 py-2 text-sm text-white/60">No games installed yet</p>
        ) : (
          games.map((game) => (
            <DockMenuItem
              key={game.id}
              menuId={menuId}
              onSelect={() => host.launchGame(game.id, game.defaultRoomId)}
            >
              <span
                aria-hidden
                className="grid size-9 place-items-center rounded-lg bg-white/10 text-lg"
              >
                {game.icon}
              </span>
              <span className="font-medium">{game.name}</span>
            </DockMenuItem>
          ))
        )
      }
    </DockMenu>
  )
}

export { GamesMenu }

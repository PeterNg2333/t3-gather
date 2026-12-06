import { useId, useState } from 'react'
import { ChevronUp, LayoutGrid, LogOut } from 'lucide-react'
import { useHostState, useShell } from '@/ui/shell.hooks.ts'
import { DockButton } from './DockButton.tsx'
import { GamesMenu } from './GamesMenu.tsx'
import { SelfChip } from './SelfChip.tsx'
import { SkinMenu } from './SkinMenu.tsx'
import './dock.css'

const Dock = () => {
  const { kernel, auth } = useShell()
  const panels = useHostState((state) => state.slots.sidebar)
  const openPanelId = useHostState((state) => state.sidebar)
  const activeGame = useHostState((state) => state.activeGame)
  const menuId = useId()
  const [expanded, setExpanded] = useState(false)

  return (
    <>
      {activeGame && (
        <button
          type="button"
          className="gather-game-toggle"
          aria-label="Gather menu"
          aria-expanded={expanded}
          aria-controls={menuId}
          popoverTarget={menuId}
          title="Gather menu"
        >
          <LayoutGrid size={20} aria-hidden />
          <ChevronUp size={13} aria-hidden className={expanded ? 'rotate-180' : ''} />
        </button>
      )}
      <nav
        key={activeGame ? 'game' : 'office'}
        id={menuId}
        popover={activeGame ? 'auto' : undefined}
        onToggle={(event) => {
          if (event.target === event.currentTarget) setExpanded(event.newState === 'open')
        }}
        aria-label="Dock"
        className={
          activeGame
            ? 'gather-game-dock'
            : 'absolute bottom-2 left-1/2 z-40 flex max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-0.5 rounded-2xl bg-(--surface)/95 p-1 text-(--text) shadow-[0_12px_32px_rgba(0,0,0,0.45)] ring-1 ring-white/10 backdrop-blur sm:bottom-4 sm:gap-1 sm:p-1.5'
        }
      >
        <SelfChip />
        <span aria-hidden className="mx-0.5 h-6 w-px bg-white/10 sm:mx-1 sm:h-8" />
        {panels.map((panel) => (
          <DockButton
            key={`${panel.pluginId}/${panel.id}`}
            label={panel.label ?? panel.id}
            icon={panel.icon ?? LayoutGrid}
            badge={panel.badge}
            pressed={openPanelId === panel.id}
            onClick={() => {
              if (activeGame) document.getElementById(menuId)?.hidePopover()
              kernel.host.toggleSidebar(panel.id)
            }}
          />
        ))}
        <GamesMenu />
        <SkinMenu />
        <span aria-hidden className="mx-0.5 h-6 w-px bg-white/10 sm:mx-1 sm:h-8" />
        <DockButton label="Sign out" icon={LogOut} onClick={() => void auth.signOut()} />
      </nav>
    </>
  )
}

export { Dock }

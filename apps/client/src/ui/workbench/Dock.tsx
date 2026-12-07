import { useId, useRef, useState, type ReactNode } from 'react'
import { LayoutGrid, LogOut, Settings } from 'lucide-react'
import { useHostState, useShell } from '@/ui/shell.hooks.ts'
import { DockButton } from './DockButton.tsx'
import { GamesMenu } from './GamesMenu.tsx'
import { SelfChip } from './SelfChip.tsx'
import { SkinMenu } from './SkinMenu.tsx'
import './dock.css'

const Dock = ({ children }: { children: ReactNode }) => {
  const { kernel, auth } = useShell()
  const panels = useHostState((state) => state.slots.sidebar)
  const openPanelId = useHostState((state) => state.sidebar)
  const activeGame = useHostState((state) => state.activeGame)
  const menuId = useId()
  const menuToggle = useRef<HTMLButtonElement>(null)
  const [expanded, setExpanded] = useState(false)
  if (activeGame?.gameId === 'qq-farm') return null

  const close = () => {
    document.getElementById(menuId)?.hidePopover()
    menuToggle.current?.focus()
  }

  return (
    <section aria-label="Gather bar" className="gather-bar">
      {children}
      <button
        ref={menuToggle}
        type="button"
        className="gather-settings-toggle"
        aria-label="Settings"
        aria-expanded={expanded}
        aria-controls={menuId}
        popoverTarget={menuId}
        title="Settings"
      >
        <Settings size={21} aria-hidden />
      </button>
      <nav
        id={menuId}
        popover="auto"
        onToggle={(event) => {
          if (event.target === event.currentTarget) setExpanded(event.newState === 'open')
        }}
        aria-label="Settings"
        className="gather-settings"
      >
        <SelfChip />
        {panels
          .filter((panel) => panel.showInDock !== false)
          .map((panel) => (
            <DockButton
              key={`${panel.pluginId}/${panel.id}`}
              label={panel.label ?? panel.id}
              icon={panel.icon ?? LayoutGrid}
              badge={panel.badge}
              pressed={openPanelId === panel.id}
              onClick={() => {
                close()
                kernel.host.toggleSidebar(panel.id)
              }}
            />
          ))}
        <GamesMenu />
        <SkinMenu />
        <DockButton
          label="Sign out"
          icon={LogOut}
          onClick={() => {
            close()
            void auth.signOut()
          }}
        />
      </nav>
    </section>
  )
}

export { Dock }

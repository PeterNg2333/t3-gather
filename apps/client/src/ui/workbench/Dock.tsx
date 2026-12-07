import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { ChevronUp, LayoutGrid, LogOut } from 'lucide-react'
import { useHostState, useShell } from '@/ui/shell.hooks.ts'
import { DockButton } from './DockButton.tsx'
import { GamesMenu } from './GamesMenu.tsx'
import { SelfChip } from './SelfChip.tsx'
import { SkinMenu } from './SkinMenu.tsx'
import './dock.css'

const compactQuery = window.matchMedia('(max-width: 760px)')
const subscribeCompact = (listener: () => void) => {
  compactQuery.addEventListener('change', listener)
  return () => compactQuery.removeEventListener('change', listener)
}

const Dock = ({ children }: { children: ReactNode }) => {
  const { kernel, auth } = useShell()
  const panels = useHostState((state) => state.slots.sidebar)
  const openPanelId = useHostState((state) => state.sidebar)
  const activeGame = useHostState((state) => state.activeGame)
  const menuId = useId()
  const menuToggle = useRef<HTMLButtonElement>(null)
  const [expanded, setExpanded] = useState(false)
  const narrow = useSyncExternalStore(subscribeCompact, () => compactQuery.matches)
  const compact = Boolean(activeGame) || narrow
  useEffect(() => {
    if (compact) document.getElementById(menuId)?.hidePopover()
  }, [activeGame, compact, menuId])

  return (
    <section
      aria-label="Gather bar"
      className="gather-bar"
      data-game={Boolean(activeGame)}
      data-compact={compact}
    >
      {!compact && <SelfChip />}
      {!compact && <span aria-hidden className="gather-bar-separator" />}
      {children}
      {compact && (
        <button
          ref={menuToggle}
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
        key={compact ? 'compact' : 'office'}
        id={menuId}
        popover={compact ? 'auto' : undefined}
        onToggle={(event) => {
          if (event.target === event.currentTarget) setExpanded(event.newState === 'open')
        }}
        aria-label="Dock"
        className={compact ? 'gather-game-dock' : 'gather-bar-tools'}
      >
        {compact && <SelfChip />}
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
                if (compact) {
                  document.getElementById(menuId)?.hidePopover()
                  menuToggle.current?.focus()
                }
                kernel.host.toggleSidebar(panel.id)
              }}
            />
          ))}
        <GamesMenu />
        <SkinMenu />
        <span aria-hidden className="mx-0.5 h-6 w-px bg-white/10 sm:mx-1 sm:h-8" />
        <DockButton label="Sign out" icon={LogOut} onClick={() => void auth.signOut()} />
      </nav>
    </section>
  )
}

export { Dock }

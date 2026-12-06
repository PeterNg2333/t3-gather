import { LogOut, PanelRight } from 'lucide-react'
import { useHostState, useShell } from '@/ui/shell.hooks.ts'
import { DockButton } from './DockButton.tsx'
import { GamesMenu } from './GamesMenu.tsx'
import { SelfChip } from './SelfChip.tsx'
import { SkinMenu } from './SkinMenu.tsx'

const Dock = () => {
  const { kernel, auth } = useShell()
  const panels = useHostState((state) => state.slots.sidebar)
  const openPanelId = useHostState((state) => state.sidebar)

  return (
    <nav
      aria-label="Dock"
      className="absolute bottom-4 left-1/2 z-40 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-1 rounded-2xl bg-[#1c2035]/95 p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.45)] ring-1 ring-white/10 backdrop-blur"
    >
      <SelfChip />
      <span aria-hidden className="mx-1 h-8 w-px bg-white/10" />
      {panels.map((panel) => (
        <DockButton
          key={`${panel.pluginId}/${panel.id}`}
          label={panel.label ?? panel.id}
          icon={panel.icon ?? PanelRight}
          badge={panel.badge}
          pressed={openPanelId === panel.id}
          onClick={() => kernel.host.toggleSidebar(panel.id)}
        />
      ))}
      <GamesMenu />
      <SkinMenu />
      <span aria-hidden className="mx-1 h-8 w-px bg-white/10" />
      <DockButton label="Sign out" icon={LogOut} onClick={() => void auth.signOut()} />
    </nav>
  )
}

export { Dock }

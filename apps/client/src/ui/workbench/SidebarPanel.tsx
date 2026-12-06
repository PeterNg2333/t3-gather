import { X } from 'lucide-react'
import { useHostState, useShell } from '@/ui/shell.hooks.ts'
import { SlotView } from '@/ui/SlotView.tsx'

const SidebarPanel = () => {
  const { host } = useShell().kernel
  const panels = useHostState((state) => state.slots.sidebar)
  const openPanelId = useHostState((state) => state.sidebar)
  const panel = panels.find((candidate) => candidate.id === openPanelId)

  if (!panel) {
    return null
  }
  const label = panel.label ?? panel.id

  return (
    <aside
      aria-label={label}
      className="flex w-[min(380px,100vw)] shrink-0 flex-col border-l border-white/10 bg-[#161a2e] text-white"
    >
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/10 px-4">
        <h2 className="text-sm font-semibold">{label}</h2>
        <button
          type="button"
          aria-label={`Close ${label}`}
          onClick={() => host.toggleSidebar(panel.id)}
          className="rounded-lg p-1.5 text-white/60 hover:bg-white/10 hover:text-white"
        >
          <X aria-hidden size={18} />
        </button>
      </header>
      <SlotView
        key={`${panel.pluginId}/${panel.id}`}
        entry={panel}
        className="relative min-h-0 flex-1 overflow-hidden"
      />
    </aside>
  )
}

export { SidebarPanel }

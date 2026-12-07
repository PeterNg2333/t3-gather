import { useHostState, useShell } from '@/ui/shell.hooks.ts'
import { SlotView } from '@/ui/SlotView.tsx'
import { X } from 'lucide-react'
import { useEffect, useRef } from 'react'

const PanelDialog = () => {
  const { host } = useShell().kernel
  const panels = useHostState((state) => state.slots.sidebar)
  const openPanelId = useHostState((state) => state.sidebar)
  const panel = panels.find((candidate) => candidate.id === openPanelId)
  const container = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!panel) return
    const opener = document.activeElement
    const element = container.current
    element?.focus()
    const close = () => {
      if (host.getState().sidebar === panel.id) host.toggleSidebar(panel.id)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) close()
    }
    const onPointer = (event: PointerEvent) => {
      const target = event.target
      if (
        target instanceof Element &&
        !element?.contains(target) &&
        !target.closest('[aria-label="Unified input"], [aria-label="Settings"], [popover]')
      )
        close()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
      if (
        opener instanceof HTMLElement &&
        (element?.contains(document.activeElement) || document.activeElement === document.body)
      )
        opener.focus()
    }
  }, [panel, host])
  if (!panel) return null

  return (
    <section
      role="dialog"
      ref={container}
      tabIndex={-1}
      aria-modal="false"
      aria-label={panel.label ?? panel.id}
      key={`${panel.pluginId}/${panel.id}`}
      className="absolute top-3 right-3 bottom-20 z-40 flex max-h-[min(640px,calc(var(--gather-page-height)-6rem))] w-[min(440px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-white/15 bg-(--surface) text-(--text) shadow-2xl"
    >
      <header className="flex shrink-0 items-center justify-between border-b border-white/10 px-3 py-2">
        <h2 className="text-sm font-semibold">{panel.label ?? panel.id}</h2>
        <button
          type="button"
          aria-label={`Close ${panel.label ?? panel.id}`}
          onClick={() => host.toggleSidebar(panel.id)}
        >
          <X size={18} />
        </button>
      </header>
      <SlotView entry={panel} className="min-h-0 flex-1 overflow-auto" />
    </section>
  )
}

export { PanelDialog }

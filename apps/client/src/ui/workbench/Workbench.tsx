import { GameLayer } from '@/ui/game/GameLayer.tsx'
import { useHostState } from '@/ui/shell.hooks.ts'
import { SlotView } from '@/ui/SlotView.tsx'
import { Dock } from './Dock.tsx'
import { ModalHost } from './ModalHost.tsx'
import { PanelDialog } from './PanelDialog.tsx'

const Workbench = () => {
  const stage = useHostState((state) => state.slots.stage)
  const topbar = useHostState((state) => state.slots.topbar)
  const overlays = useHostState((state) => state.slots.modal)
  const composers = useHostState((state) => state.slots.composer)
  const activeGame = useHostState((state) => state.activeGame)

  return (
    <div className="relative h-full w-full overflow-hidden bg-(--surface) text-(--text)">
      <div className="relative h-full w-full">
        <main aria-label="Office" className="absolute inset-0">
          {stage.map((entry) => (
            <SlotView
              key={`${entry.pluginId}/${entry.id}`}
              entry={entry}
              className="absolute inset-0"
            />
          ))}
          {stage.length === 0 && (
            <div className="grid h-full place-items-center bg-[radial-gradient(color-mix(in_srgb,var(--text)_12%,transparent)_1px,transparent_1px)] [background-size:24px_24px]">
              <p className="rounded-full bg-black/30 px-4 py-2 text-sm text-white/60">
                The office floor is still being set up.
              </p>
            </div>
          )}
        </main>
        {topbar.length > 0 && (
          <header className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center gap-2">
            {topbar.map((entry) => (
              <SlotView
                key={`${entry.pluginId}/${entry.id}`}
                entry={entry}
                className="pointer-events-auto"
              />
            ))}
          </header>
        )}
        <GameLayer />
        <div
          className={`pointer-events-none absolute z-30 mx-auto flex max-w-xl flex-col gap-2 ${activeGame ? 'left-2 right-20 bottom-2' : 'inset-x-3 bottom-20 sm:bottom-24'}`}
        >
          {composers.map((entry) => (
            <SlotView
              key={`${entry.pluginId}/${entry.id}`}
              entry={entry}
              className="pointer-events-auto"
            />
          ))}
        </div>
        <Dock />
      </div>
      <PanelDialog />
      {overlays.map((entry) => (
        <SlotView key={`${entry.pluginId}/${entry.id}`} entry={entry} className="contents" />
      ))}
      <ModalHost />
    </div>
  )
}

export { Workbench }

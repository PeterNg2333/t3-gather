import { GameLayer } from '@/ui/game/GameLayer.tsx'
import { useHostState } from '@/ui/shell.hooks.ts'
import { SlotView } from '@/ui/SlotView.tsx'
import { Dock } from './Dock.tsx'
import { ModalHost } from './ModalHost.tsx'
import { PanelDialog } from './PanelDialog.tsx'
import './workbench.css'

const Workbench = () => {
  const stage = useHostState((state) => state.slots.stage)
  const topbar = useHostState((state) => state.slots.topbar)
  const overlays = useHostState((state) => state.slots.modal)
  const composers = useHostState((state) => state.slots.composer)
  const game = useHostState((state) => state.activeGame?.gameId)

  return (
    <div className="gather-viewport text-(--text)">
      <section aria-label="Gather landscape" className="gather-workbench" data-office={!game}>
        <div className="relative min-h-0 w-full flex-1">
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
        </div>
        {game !== 'qq-farm' && (
          <Dock>
            {composers.map((entry) => (
              <SlotView
                key={`${entry.pluginId}/${entry.id}`}
                entry={entry}
                className="gather-bar-composer"
              />
            ))}
          </Dock>
        )}
        <PanelDialog />
      </section>
      {overlays.map((entry) => (
        <SlotView key={`${entry.pluginId}/${entry.id}`} entry={entry} className="contents" />
      ))}
      <ModalHost />
    </div>
  )
}

export { Workbench }

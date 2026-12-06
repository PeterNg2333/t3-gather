import { useHostState, useShell } from '@/ui/shell.hooks.ts'
import { SlotView } from '@/ui/SlotView.tsx'
import { DialogFrame } from './DialogFrame.tsx'

const PanelDialog = () => {
  const { host } = useShell().kernel
  const panels = useHostState((state) => state.slots.sidebar)
  const openPanelId = useHostState((state) => state.sidebar)
  const panel = panels.find((candidate) => candidate.id === openPanelId)
  if (!panel) return null

  return (
    <DialogFrame
      key={`${panel.pluginId}/${panel.id}`}
      title={panel.label ?? panel.id}
      onDismiss={() => {
        if (host.getState().sidebar === panel.id) host.toggleSidebar(panel.id)
      }}
    >
      <SlotView entry={panel} className="h-full min-h-0" />
    </DialogFrame>
  )
}

export { PanelDialog }

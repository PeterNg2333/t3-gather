import { ErrorBoundary } from '@/ui/ErrorBoundary.tsx'
import { useHostState, useShell } from '@/ui/shell.hooks.ts'
import { DialogFrame } from './DialogFrame.tsx'

const ModalHost = () => {
  const { host } = useShell().kernel
  const modal = useHostState((state) => state.modal)
  if (!modal) return null
  return (
    <DialogFrame key={modal.id} title={modal.title} onDismiss={() => host.closeModal()}>
      <div className="p-4">
        <ErrorBoundary fallback={(error) => <p role="alert">{error.message}</p>}>
          <modal.Component />
        </ErrorBoundary>
      </div>
    </DialogFrame>
  )
}

export { ModalHost }

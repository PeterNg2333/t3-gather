import { X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { ModalEntry } from '@/kernel/sdk.ts'
import { ErrorBoundary } from '@/ui/ErrorBoundary.tsx'
import { useHostState, useShell } from '@/ui/shell.hooks.ts'

const ModalDialog = ({ entry }: { entry: ModalEntry }) => {
  const { host } = useShell().kernel
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  return (
    <dialog
      ref={dialogRef}
      aria-label={entry.title}
      onClose={(event) => {
        if (!event.currentTarget.open) {
          host.closeModal()
        }
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          event.currentTarget.close()
        }
      }}
      className="m-auto w-[min(560px,calc(100vw-2rem))] rounded-2xl bg-[#1c2035] p-0 text-white shadow-2xl ring-1 ring-white/10 backdrop:bg-slate-950/60 backdrop:backdrop-blur-sm"
    >
      <div className="flex flex-col">
        <header className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <h2 className="font-semibold">{entry.title}</h2>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={() => dialogRef.current?.close()}
            className="rounded-lg p-1.5 text-white/60 hover:bg-white/10 hover:text-white"
          >
            <X aria-hidden size={18} />
          </button>
        </header>
        <div className="max-h-[70vh] overflow-auto p-5">
          <ErrorBoundary fallback={(error) => <p role="alert">{error.message}</p>}>
            <entry.Component />
          </ErrorBoundary>
        </div>
      </div>
    </dialog>
  )
}

const ModalHost = () => {
  const modal = useHostState((state) => state.modal)
  return modal ? <ModalDialog key={modal.id} entry={modal} /> : null
}

export { ModalHost }

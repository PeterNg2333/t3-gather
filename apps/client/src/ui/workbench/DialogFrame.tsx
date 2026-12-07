import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { containDialogTab, outsideDialog } from './dialog.helper.ts'

interface DialogFrameProps {
  title: string
  onDismiss(): void
  children: ReactNode
}

const DialogFrame = ({ title, onDismiss, children }: DialogFrameProps) => {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const mounted = useRef(false)
  const backdropDown = useRef(false)

  useEffect(() => {
    const dialog = dialogRef.current
    const opener = document.activeElement
    mounted.current = true
    dialog?.showModal()
    return () => {
      mounted.current = false
      dialog?.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])

  const dismiss = (): void => {
    dialogRef.current?.close()
    onDismiss()
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label={title}
      tabIndex={-1}
      onCancel={(event) => {
        event.preventDefault()
        dismiss()
      }}
      onClose={(event) => {
        if (mounted.current && !event.currentTarget.open) onDismiss()
      }}
      onKeyDown={(event) => {
        event.stopPropagation()
        containDialogTab(event.currentTarget, event)
      }}
      onPointerDown={(event) => {
        event.stopPropagation()
        backdropDown.current = outsideDialog(event.currentTarget, event.clientX, event.clientY)
      }}
      onClick={(event) => {
        event.stopPropagation()
        if (
          backdropDown.current &&
          outsideDialog(event.currentTarget, event.clientX, event.clientY)
        )
          dismiss()
        backdropDown.current = false
      }}
      className="bottom-[var(--gather-safe-bottom)] m-auto h-[min(560px,calc(var(--gather-page-height)-1rem))] max-h-none w-[min(480px,calc(100vw-1rem))] max-w-none overflow-hidden rounded-2xl border border-white/10 bg-(--surface) p-0 text-(--text) shadow-2xl backdrop:bg-slate-950/65 backdrop:backdrop-blur-sm"
    >
      <div className="flex h-full min-h-0 flex-col">
        <header className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-white/10 px-3">
          <h2 className="truncate text-sm font-semibold">{title}</h2>
          <button
            type="button"
            aria-label={`Close ${title}`}
            title="Close"
            onClick={dismiss}
            className="grid size-8 shrink-0 place-items-center rounded-lg opacity-70 hover:bg-white/10 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-(--accent)"
          >
            <X aria-hidden size={18} />
          </button>
        </header>
        <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </dialog>
  )
}

export { DialogFrame }

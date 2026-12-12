import { cancelFarmDialog, handleFarmDialogKey } from './farm-modal.helper.ts'
import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { useFarmLocale } from './locale.context.ts'

interface FarmModalProps {
  title: string
  onClose(): void
  children: ReactNode
  footer?: ReactNode
  className?: string
  viewport?: boolean
}

const FarmModal = ({ title, onClose, children, footer, className, viewport }: FarmModalProps) => {
  const { t } = useFarmLocale()
  const ref = useRef<HTMLDivElement>(null)
  const native = useRef<HTMLDialogElement>(null)
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])
  useEffect(() => {
    const opener = document.activeElement
    const dialog = native.current
    const panel = dialog ?? ref.current!
    dialog?.showModal()
    panel.querySelector<HTMLButtonElement>('button')?.focus()
    const keydown = (event: KeyboardEvent): void =>
      handleFarmDialogKey(event, panel, closeRef.current)
    document.addEventListener('keydown', keydown, true)
    return () => {
      dialog?.close()
      document.removeEventListener('keydown', keydown, true)
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [viewport])
  const panelClass = ['farm-modal', className].filter(Boolean).join(' ')
  const content = (
    <>
      <header className="farm-modal-header">
        <h2>{title}</h2>
        <button
          type="button"
          className="farm-icon-button"
          onClick={onClose}
          aria-label={t('close')}
        >
          <X size={20} />
        </button>
      </header>
      <div className="farm-modal-body">{children}</div>
      {footer && <footer className="farm-modal-footer">{footer}</footer>}
    </>
  )
  if (viewport)
    return (
      <dialog
        ref={native}
        role="dialog"
        className={panelClass}
        aria-label={title}
        onCancel={(event) => {
          event.preventDefault()
          cancelFarmDialog(event.currentTarget, onClose)
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose()
        }}
      >
        {content}
      </dialog>
    )
  return (
    <div
      className="farm-modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={panelClass}>
        {content}
      </div>
    </div>
  )
}

export { FarmModal }

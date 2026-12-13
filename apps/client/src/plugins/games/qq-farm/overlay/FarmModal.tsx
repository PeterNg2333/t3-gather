import { cancelFarmDialog, handleFarmDialogKey } from './farm-modal.helper.ts'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { useFarmLocale } from './locale.context.ts'
import { FarmDialogNotices } from './FarmNotices.tsx'

interface FarmModalProps {
  title: string
  onClose(): void
  children: ReactNode
  footer?: ReactNode
  className?: string
}

const FarmModal = ({ title, onClose, children, footer, className }: FarmModalProps) => {
  const { t } = useFarmLocale()
  const native = useRef<HTMLDialogElement>(null)
  const closeRef = useRef(onClose)
  useLayoutEffect(() => {
    closeRef.current = onClose
  }, [onClose])
  useLayoutEffect(() => {
    const opener = document.activeElement
    const dialog = native.current
    if (!dialog) return
    dialog.showModal()
    const keydown = (event: KeyboardEvent): void =>
      handleFarmDialogKey(event, dialog, closeRef.current)
    document.addEventListener('keydown', keydown, true)
    return () => {
      dialog.close()
      document.removeEventListener('keydown', keydown, true)
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])
  const panelClass = ['farm-modal', className].filter(Boolean).join(' ')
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
      <FarmDialogNotices />
    </dialog>
  )
}

export { FarmModal }

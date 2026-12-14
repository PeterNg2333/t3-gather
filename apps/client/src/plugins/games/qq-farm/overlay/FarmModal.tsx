import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { attachModalDialog } from './farm-dialog.hooks.ts'
import { cancelFarmDialog } from './farm-modal.helper.ts'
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
  const panelClass = ['farm-modal', className].filter(Boolean).join(' ')
  return (
    <dialog
      ref={attachModalDialog}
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
          data-farm-dialog-close=""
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

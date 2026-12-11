import { containFarmModalTab } from './farm-modal.helper.ts'
import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { useFarmLocale } from './locale.context.ts'

interface FarmModalProps {
  title: string
  onClose(): void
  children: ReactNode
  footer?: ReactNode
  className?: string
}

const FarmModal = ({ title, onClose, children, footer, className }: FarmModalProps) => {
  const { t } = useFarmLocale()
  const ref = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])
  useEffect(() => {
    const opener = document.activeElement
    const panel = ref.current!
    panel.querySelector<HTMLButtonElement>('button')?.focus()
    const keydown = (event: KeyboardEvent): void => {
      const confirmation = panel.querySelector<HTMLElement>('[data-farm-confirm]')
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        if (confirmation)
          confirmation.querySelector<HTMLButtonElement>('[data-farm-confirm-cancel]')?.click()
        else closeRef.current()
        return
      }
      containFarmModalTab(confirmation ?? panel, event)
    }
    document.addEventListener('keydown', keydown, true)
    return () => {
      document.removeEventListener('keydown', keydown, true)
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])
  return (
    <div
      className="farm-modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={['farm-modal', className].filter(Boolean).join(' ')}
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
      </div>
    </div>
  )
}

export { FarmModal }

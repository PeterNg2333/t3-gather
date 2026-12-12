import { useEffect, useRef, type ReactNode } from 'react'
import { productionContextLayout } from '../scene/production-layout.helper.ts'
import { containFarmModalTab } from './farm-modal.helper.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

const FarmProductionContext = ({
  overlay,
  title,
  point,
  onClose,
  children,
  expanded,
}: {
  overlay: FarmOverlayModel
  title: string
  point: { x: number; y: number }
  onClose(): void
  expanded?: boolean
  children: ReactNode
}) => {
  const { t } = useFarmLocale()
  const close = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)
  const trigger = useRef<HTMLElement | null>(null)
  const closeAction = useRef(onClose)
  const { frame, width, height, left, top } = productionContextLayout(overlay.size, point, expanded)
  useEffect(() => {
    closeAction.current = onClose
  }, [onClose])
  useEffect(() => {
    if (!trigger.current && document.activeElement instanceof HTMLElement)
      trigger.current = document.activeElement
    close.current?.focus({ preventScroll: true })
    const keydown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('details[open]')) return
      const confirmation = panel.current?.querySelector<HTMLElement>('[data-farm-confirm]')
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        if (confirmation)
          confirmation.querySelector<HTMLButtonElement>('[data-farm-confirm-cancel]')?.click()
        else closeAction.current()
      } else if (panel.current) containFarmModalTab(confirmation ?? panel.current, event)
    }
    document.addEventListener('keydown', keydown, true)
    return () => {
      document.removeEventListener('keydown', keydown, true)
      if (trigger.current?.isConnected) trigger.current.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    if (panel.current && !panel.current.contains(document.activeElement))
      close.current?.focus({ preventScroll: true })
  }, [overlay.snapshot.busy])
  const dismiss = () => {
    onClose()
  }
  return (
    <section
      ref={panel}
      className="farm-production-context"
      role="dialog"
      aria-label={title}
      style={{
        left: (left - frame.left) / frame.scale,
        top: (top - frame.top) / frame.scale,
        width,
        maxHeight: height,
        transform: `scale(${1 / frame.scale})`,
        transformOrigin: 'top left',
      }}
    >
      <header>
        <h3>{title}</h3>
        <button ref={close} type="button" aria-label={t('close')} onClick={dismiss}>
          ×
        </button>
      </header>
      <div className="farm-production-context-body">{children}</div>
    </section>
  )
}

export { FarmProductionContext }

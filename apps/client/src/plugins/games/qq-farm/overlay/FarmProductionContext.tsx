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
}: {
  overlay: FarmOverlayModel
  title: string
  point: { x: number; y: number }
  onClose(): void
  children: ReactNode
}) => {
  const { t } = useFarmLocale()
  const close = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)
  const trigger = useRef<HTMLElement | null>(null)
  const { frame, width, height, left, top } = productionContextLayout(overlay.size, point)
  useEffect(() => {
    if (!trigger.current && document.activeElement instanceof HTMLElement)
      trigger.current = document.activeElement
    close.current?.focus({ preventScroll: true })
    return () => {
      if (trigger.current?.isConnected) trigger.current.focus({ preventScroll: true })
    }
  }, [])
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
      onKeyDown={(event) => {
        if (panel.current) containFarmModalTab(panel.current, event.nativeEvent)
        if (event.key !== 'Escape') return
        event.stopPropagation()
        dismiss()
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

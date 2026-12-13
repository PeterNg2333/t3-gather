import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { productionContextLayout } from '../scene/production-layout.helper.ts'
import { cancelFarmDialog, handleFarmDialogKey } from './farm-modal.helper.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'
import { FarmDialogNotices } from './FarmNotices.tsx'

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
  const panel = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLElement | null>(null)
  const closeAction = useRef(onClose)
  const { frame, width, height, left, top } = productionContextLayout(overlay.size, point, expanded)
  useEffect(() => {
    closeAction.current = onClose
  }, [onClose])
  const compactDialog = frame.scale < 0.5
  useLayoutEffect(() => {
    const dialog = panel.current
    if (!dialog) return
    if (!trigger.current && document.activeElement instanceof HTMLElement)
      trigger.current = document.activeElement
    if (compactDialog) dialog.showModal()
    else dialog.show()
    close.current?.focus({ preventScroll: true })
    return () => dialog.close()
  }, [compactDialog])
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('details[open]')) return
      if (panel.current) handleFarmDialogKey(event, panel.current, closeAction.current)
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
  return (
    <dialog
      ref={panel}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      onCancel={(event) => {
        event.preventDefault()
        cancelFarmDialog(event.currentTarget, onClose)
      }}
      className="farm-production-context"
      role="dialog"
      aria-label={title}
      style={
        compactDialog
          ? undefined
          : {
              left: (left - frame.left) / frame.scale,
              top: (top - frame.top + (expanded ? height / 2 : 0)) / frame.scale,
              width,
              maxHeight: height,
              transform: `scale(${1 / frame.scale}) translateY(${expanded ? '-50%' : '0'})`,
              transformOrigin: 'top left',
            }
      }
    >
      <header>
        <h3>{title}</h3>
        <button ref={close} type="button" aria-label={t('close')} onClick={onClose}>
          ×
        </button>
      </header>
      <div className="farm-production-context-body">{children}</div>
      {compactDialog && <FarmDialogNotices />}
    </dialog>
  )
}

export { FarmProductionContext }

import type { ReactNode } from 'react'
import { productionContextLayout } from '../scene/production-layout.helper.ts'
import { useProductionDialog } from './farm-dialog.hooks.ts'
import { cancelFarmDialog } from './farm-modal.helper.ts'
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
  const { frame, width, height, left, top } = productionContextLayout(overlay.size, point, expanded)
  const compactDialog = frame.scale < 0.5
  const { dialogRef, bodyRef, closeButtonRef } = useProductionDialog({
    compactDialog,
    busy: overlay.snapshot.busy,
  })
  return (
    <dialog
      ref={dialogRef}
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
        <button
          ref={closeButtonRef}
          type="button"
          data-farm-dialog-close=""
          aria-label={t('close')}
          onClick={onClose}
        >
          ×
        </button>
      </header>
      <div ref={bodyRef} className="farm-production-context-body">
        {children}
      </div>
      {compactDialog && <FarmDialogNotices />}
    </dialog>
  )
}

export { FarmProductionContext }

import { useEffect, useRef, type ReactNode } from 'react'
import {
  FARM_CANVAS,
  farmCanvasLayout,
} from '@/plugins/games/qq-farm/scene/canvas-layout.helper.ts'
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
  const trigger = useRef<HTMLElement | null>(null)
  const frame = farmCanvasLayout(overlay.size.width, overlay.size.height)
  const canvasWidth = FARM_CANVAS.width * frame.scale
  const canvasHeight = FARM_CANVAS.height * frame.scale
  const width = Math.min(frame.compact ? 260 : 320, Math.max(80, canvasWidth - 16))
  const height = Math.min(frame.compact ? 208 : 260, Math.max(80, canvasHeight - 16))
  const left = Math.max(
    frame.left + 8,
    Math.min(frame.left + canvasWidth - width - 8, frame.left + point.x * frame.scale + 16),
  )
  const top = Math.max(
    frame.top + 8,
    Math.min(frame.top + canvasHeight - height - 8, frame.top + point.y * frame.scale - height / 2),
  )
  useEffect(() => {
    if (!trigger.current && document.activeElement instanceof HTMLElement)
      trigger.current = document.activeElement
    close.current?.focus()
  }, [])
  const dismiss = () => {
    onClose()
    if (trigger.current?.isConnected) trigger.current.focus()
  }
  return (
    <section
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

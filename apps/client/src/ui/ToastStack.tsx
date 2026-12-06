import { CircleCheck, CircleX, Info, TriangleAlert, X, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ToastRequest, ToastTone } from '@/kernel/sdk.ts'
import { useShell } from './shell.hooks.ts'

interface ToastItem extends ToastRequest {
  id: number
}

const TONES: Record<ToastTone, { icon: LucideIcon; className: string }> = {
  info: { icon: Info, className: 'border-sky-400 text-sky-300' },
  success: { icon: CircleCheck, className: 'border-emerald-400 text-emerald-300' },
  warning: { icon: TriangleAlert, className: 'border-amber-400 text-amber-300' },
  error: { icon: CircleX, className: 'border-rose-400 text-rose-300' },
}

const ToastCard = ({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: number) => void }) => {
  const { icon: Icon, className } = TONES[toast.tone]

  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(toast.id), toast.durationMs)
    return () => window.clearTimeout(timer)
  }, [toast, onDismiss])

  return (
    <div
      role={toast.tone === 'error' ? 'alert' : 'status'}
      data-tone={toast.tone}
      className={`pointer-events-auto flex items-start gap-3 rounded-xl border-l-4 bg-[#1c2035]/95 px-3 py-2.5 shadow-xl ring-1 ring-white/10 backdrop-blur ${className}`}
    >
      <Icon aria-hidden size={18} className="mt-0.5 shrink-0" />
      <p className="min-w-0 flex-1 text-sm break-words text-white">{toast.message}</p>
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={() => onDismiss(toast.id)}
        className="rounded-md p-0.5 text-white/50 hover:bg-white/10 hover:text-white"
      >
        <X aria-hidden size={16} />
      </button>
    </div>
  )
}

const ToastStack = () => {
  const { kernel } = useShell()
  const [toasts, setToasts] = useState<readonly ToastItem[]>([])
  const nextId = useRef(0)

  useEffect(
    () =>
      kernel.events.on('ui:toast', (request) => {
        nextId.current += 1
        const toast = { ...request, id: nextId.current }
        setToasts((current) => [...current, toast])
      }),
    [kernel],
  )

  const dismiss = useCallback(
    (id: number) => setToasts((current) => current.filter((toast) => toast.id !== id)),
    [],
  )

  return (
    <section
      aria-label="Notifications"
      className="pointer-events-none fixed top-16 left-1/2 z-50 flex w-[min(360px,calc(100vw-2rem))] -translate-x-1/2 flex-col gap-2"
    >
      {toasts.map((toast) => (
        <ToastCard key={toast.id} toast={toast} onDismiss={dismiss} />
      ))}
    </section>
  )
}

export { ToastStack }

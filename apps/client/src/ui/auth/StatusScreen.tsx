import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

interface StatusAction {
  label: string
  onClick: () => void
}

interface StatusScreenProps {
  icon: LucideIcon
  title: string
  busy?: boolean
  action?: StatusAction
  children?: ReactNode
}

const StatusScreen = ({ icon: Icon, title, busy = false, action, children }: StatusScreenProps) => (
  <main
    aria-busy={busy}
    className="grid h-full min-h-0 place-items-center overflow-auto bg-(--surface) p-4 text-(--text)"
  >
    <section className="w-[min(360px,100%)] rounded-3xl border border-white/10 bg-black/25 p-6 text-center shadow-2xl backdrop-blur">
      <span className="mx-auto grid size-11 place-items-center rounded-2xl bg-white/10 text-(--accent)">
        <Icon aria-hidden size={24} className={busy ? 'animate-spin' : undefined} />
      </span>
      <h1 className="mt-4 text-lg font-semibold">{title}</h1>
      {children && <div className="mt-3 space-y-3 text-sm text-white/70">{children}</div>}
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="mt-6 rounded-xl bg-white/10 px-4 py-2 text-sm font-medium hover:bg-white/20"
        >
          {action.label}
        </button>
      )}
    </section>
  </main>
)

export { StatusScreen }
export type { StatusAction }

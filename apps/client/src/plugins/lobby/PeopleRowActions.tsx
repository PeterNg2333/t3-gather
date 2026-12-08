import { useEffect, useRef, useState } from 'react'
import { MoreHorizontal, type LucideIcon } from 'lucide-react'

interface TeammateAction {
  id: string
  label: string
  icon: LucideIcon
  disabled?: boolean
  onSelect: () => void
}

interface PeopleRowActionsProps {
  actions: readonly TeammateAction[]
  visibleCount: number
}

interface MenuPlacement {
  top?: number
  bottom?: number
  right: number
}

const MENU_ESTIMATED_HEIGHT = 136

const computeMenuPlacement = (triggerRect: DOMRect): MenuPlacement => {
  const right = Math.max(8, window.innerWidth - triggerRect.right)
  const spaceBelow = window.innerHeight - triggerRect.bottom
  if (spaceBelow < MENU_ESTIMATED_HEIGHT && triggerRect.top > spaceBelow) {
    return { bottom: Math.max(8, window.innerHeight - triggerRect.top + 4), right }
  }
  return { top: Math.max(8, triggerRect.bottom + 4), right }
}

const PeopleRowActions = ({ actions, visibleCount }: PeopleRowActionsProps) => {
  const [open, setOpen] = useState(false)
  const [placement, setPlacement] = useState<MenuPlacement | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const clampedVisible = Math.max(0, Math.min(actions.length, visibleCount))
  const inlineActions = actions.slice(0, clampedVisible)
  const overflowActions = actions.slice(clampedVisible)
  const isMenuOpen = open && overflowActions.length > 0

  useEffect(() => {
    if (!isMenuOpen) return
    const close = () => setOpen(false)
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target
      if (
        target instanceof Node &&
        !menuRef.current?.contains(target) &&
        !triggerRef.current?.contains(target)
      ) {
        close()
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        close()
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [isMenuOpen])

  const toggleMenu = () => {
    if (isMenuOpen) {
      setOpen(false)
      return
    }
    const rect = triggerRef.current?.getBoundingClientRect()
    if (rect) setPlacement(computeMenuPlacement(rect))
    setOpen(true)
  }

  return (
    <div className="flex shrink-0 items-center gap-1">
      {inlineActions.map((action) => {
        const Icon = action.icon
        return (
          <button
            key={action.id}
            type="button"
            disabled={action.disabled}
            aria-label={action.label}
            title={action.label}
            onClick={action.onSelect}
            className="grid h-7 w-7 place-items-center rounded-lg bg-white/10 text-(--text) transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-sky-400 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <Icon size={14} aria-hidden />
          </button>
        )
      })}
      {overflowActions.length > 0 && (
        <>
          <button
            ref={triggerRef}
            type="button"
            aria-label="More actions"
            title="More actions"
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
            onClick={toggleMenu}
            className="grid h-7 w-7 place-items-center rounded-lg bg-white/10 text-(--text) transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <MoreHorizontal size={14} aria-hidden />
          </button>
          {isMenuOpen && placement && (
            <div
              ref={menuRef}
              role="menu"
              aria-label="More actions"
              style={placement}
              className="fixed z-50 flex min-w-36 flex-col gap-0.5 rounded-xl border border-white/15 bg-(--surface) p-1 text-(--text) shadow-2xl"
            >
              {overflowActions.map((action) => {
                const Icon = action.icon
                return (
                  <button
                    key={action.id}
                    type="button"
                    role="menuitem"
                    disabled={action.disabled}
                    onClick={() => {
                      setOpen(false)
                      action.onSelect()
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-white/15 focus-visible:bg-white/15 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <Icon size={13} aria-hidden />
                    <span>{action.label}</span>
                  </button>
                )
              })}
            </div>
          )}
        </>
      )}
    </div>
  )
}

export { PeopleRowActions }
export type { TeammateAction }

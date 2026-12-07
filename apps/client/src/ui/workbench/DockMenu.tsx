import { useId, type ReactNode } from 'react'
import type { SlotIcon } from '@/kernel/sdk.ts'
import { DockButton } from './DockButton.tsx'

interface DockMenuProps {
  anchor: string
  label: string
  icon: SlotIcon
  children: (menuId: string) => ReactNode
}

interface DockMenuItemProps {
  menuId: string
  checked?: boolean
  onSelect: () => void
  children: ReactNode
}

const DockMenu = ({ anchor, label, icon, children }: DockMenuProps) => {
  const popoverId = useId()
  const anchorName = `--dock-${anchor}`

  return (
    <>
      <DockButton label={label} icon={icon} popoverTarget={popoverId} style={{ anchorName }} />
      <div
        id={popoverId}
        popover="auto"
        style={{
          positionAnchor: anchorName,
          positionArea: 'top',
          positionTryFallbacks: 'flip-inline',
          margin: '0 0 10px',
        }}
        className="max-h-[calc(100dvh-5rem)] min-w-52 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-2xl border-0 bg-(--surface) p-1.5 text-(--text) shadow-2xl ring-1 ring-white/10"
      >
        <div role="menu" aria-label={label} className="flex flex-col gap-0.5">
          {children(popoverId)}
        </div>
      </div>
    </>
  )
}

const DockMenuItem = ({ menuId, checked, onSelect, children }: DockMenuItemProps) => (
  <button
    type="button"
    popoverTarget={menuId}
    popoverTargetAction="hide"
    role={checked === undefined ? 'menuitem' : 'menuitemradio'}
    aria-checked={checked}
    onClick={(event) => {
      onSelect()
      event.currentTarget.closest<HTMLElement>('nav[popover]')?.hidePopover()
    }}
    className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-base outline-none hover:bg-white/10 focus-visible:bg-white/10"
  >
    {children}
  </button>
)

export { DockMenu, DockMenuItem }

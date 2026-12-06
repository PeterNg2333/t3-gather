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
        style={{ positionAnchor: anchorName, positionArea: 'top', margin: '0 0 14px' }}
        className="min-w-60 rounded-2xl border-0 bg-[#1c2035] p-1.5 text-white shadow-2xl ring-1 ring-white/10"
      >
        <p className="px-2.5 pt-1.5 pb-2 text-xs font-semibold tracking-wide text-white/50 uppercase">
          {label}
        </p>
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
    onClick={onSelect}
    className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm outline-none hover:bg-white/10 focus-visible:bg-white/10"
  >
    {children}
  </button>
)

export { DockMenu, DockMenuItem }

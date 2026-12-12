import clsx from 'clsx'
import type { CSSProperties } from 'react'
import type { Readable, SlotIcon } from '@/kernel/sdk.ts'
import { BADGE_MAX } from '@/ui/constants.ts'
import { useReadable } from '@/ui/shell.hooks.ts'

interface DockButtonProps {
  label: string
  icon: SlotIcon
  pressed?: boolean
  disabled?: boolean
  badge?: Readable<number>
  popoverTarget?: string
  style?: CSSProperties
  onClick?: () => void
}

const DockBadge = ({ count }: { count: Readable<number> }) => {
  const value = useReadable(count)
  if (value <= 0) {
    return null
  }
  return (
    <>
      <span
        aria-hidden
        className="absolute -top-1 -right-1 min-w-6 rounded-full bg-rose-500 px-1 text-center text-sm leading-6 font-bold text-white ring-2 ring-[#1c2035]"
      >
        {value > BADGE_MAX ? `${BADGE_MAX}+` : value}
      </span>
      <span className="sr-only">, {value} new</span>
    </>
  )
}

const DockButton = ({
  label,
  icon: Icon,
  pressed,
  disabled,
  badge,
  popoverTarget,
  style,
  onClick,
}: DockButtonProps) => (
  <button
    type="button"
    title={label}
    disabled={disabled}
    aria-pressed={pressed}
    popoverTarget={popoverTarget}
    style={style}
    onClick={onClick}
    className={clsx(
      'relative grid size-11 shrink-0 place-items-center rounded-xl transition hover:bg-white/10 hover:text-white disabled:cursor-wait disabled:opacity-50 sm:size-12',
      pressed ? 'bg-white/15 text-white' : 'text-white/75',
    )}
  >
    <span aria-hidden>
      <Icon size={24} />
    </span>
    <span className="sr-only">{label}</span>
    {badge && <DockBadge count={badge} />}
  </button>
)

export { DockButton }

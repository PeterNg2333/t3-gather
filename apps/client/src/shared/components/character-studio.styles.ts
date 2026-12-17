const STUDIO_STYLE = {
  backdrop: [
    'pointer-events-none fixed inset-0',
    'bg-[radial-gradient(circle_at_18%_18%,rgba(246,190,66,0.22),transparent_42%),radial-gradient(circle_at_85%_82%,rgba(130,152,235,0.22),transparent_45%),linear-gradient(180deg,#242342_0%,#342c4f_58%,#4c3852_100%)]',
  ].join(' '),
  card: 'rounded-3xl border-2 border-[#2a211b] bg-[#fdf7e7] text-[#2a211b] shadow-[0_6px_0_#1e1714]',
  pillBtn:
    'rounded-full border-2 border-[#2a211b] bg-white px-3 py-1 text-xs font-bold text-[#2a211b] transition hover:bg-[#fff3cf] disabled:opacity-40',
  primaryBtn:
    'rounded-full border-2 border-[#2a211b] bg-[#f6be42] px-5 py-2 text-sm font-extrabold text-[#2a211b] shadow-[0_3px_0_#2a211b] transition hover:bg-[#ffd061] active:translate-y-0.5 disabled:opacity-50',
  secondaryBtn:
    'rounded-full border-2 border-[#2a211b] bg-white px-4 py-2 text-sm font-bold text-[#2a211b] transition hover:bg-[#f4ebd4] disabled:opacity-50',
  tabBtn:
    'rounded-full border-2 border-transparent px-3.5 py-1.5 text-xs font-bold text-[#5a4a3f] transition hover:bg-[#f2e8cf] aria-selected:border-[#2a211b] aria-selected:bg-[#f6be42] aria-selected:text-[#2a211b]',
  optionCard: [
    'flex min-w-0 flex-col items-center gap-1 rounded-2xl border-2 border-[#d9ceb8] bg-white px-1.5 py-2 text-center transition',
    'hover:border-[#8f7a62] hover:bg-[#fffcf2] aria-checked:border-[#2a211b] aria-checked:bg-[#fff5d6] aria-checked:ring-2 aria-checked:ring-[#f6be42] disabled:opacity-50',
  ].join(' '),
  swatchBtn: [
    'size-7 rounded-full border-2 border-[#2a211b]/40 transition hover:scale-105',
    'aria-checked:scale-110 aria-checked:border-[#2a211b] aria-checked:ring-2 aria-checked:ring-[#2a211b] aria-checked:ring-offset-2 aria-checked:ring-offset-[#fdf7e7]',
  ].join(' '),
  input:
    'w-full rounded-xl border-2 border-[#2a211b] bg-white px-3 py-2 text-sm font-medium text-[#2a211b] placeholder:text-[#9c8c7c] focus:outline-none focus:ring-2 focus:ring-[#f6be42]',
  dirBtn:
    'rounded-full border border-[#2a211b]/30 bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#4a3c32] transition hover:bg-[#f4ebd4] aria-pressed:border-[#2a211b] aria-pressed:bg-[#2a211b] aria-pressed:text-[#fdf7e7]',
} as const

export { STUDIO_STYLE }

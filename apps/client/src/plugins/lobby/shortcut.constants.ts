const SHORTCUTS = {
  wheelKey: 'gather:lobby-wheel',
  wheelInterval: 125,
  previewMs: 1000,
} as const

const TAB_CLASS =
  'gather-office-tab flex items-center justify-center gap-1.5 px-[1.5cqw] min-w-[clamp(38px,11cqw,52px)] text-sm font-semibold text-[#e4eae9] hover:bg-white/10 focus-visible:-outline-offset-2 disabled:opacity-45 aria-pressed:text-[#92ffe5] aria-pressed:bg-linear-to-b aria-pressed:from-transparent aria-pressed:to-[#64ffd525] aria-pressed:shadow-[inset_0_-2px_#75ffdc]'
const TILE_CLASS =
  'gather-office-tile relative grid place-items-center rounded-[10px] border border-white/35 bg-linear-to-br from-[#1e303c] to-[#080f1a] shadow-lg hover:border-white focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50'
const KEY_CLASS =
  'gather-office-key absolute -bottom-2.5 min-w-6 rounded-md border border-slate-400 bg-[#122033] px-1 font-mono text-sm font-bold text-white shadow-md group-aria-pressed:border-teal-100 group-aria-pressed:bg-[#75ffe3] group-aria-pressed:text-[#09212a]'
const EFFECT_TILE = TILE_CLASS + ' size-[clamp(44px,8cqw,64px)] grid-cols-[minmax(0,1fr)]'

export { SHORTCUTS, TAB_CLASS, TILE_CLASS, KEY_CLASS, EFFECT_TILE }

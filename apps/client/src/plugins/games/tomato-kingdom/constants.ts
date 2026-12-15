const TOMATO_PLUGIN_ID = 'tomato-kingdom'
const TOMATO_DEFAULT_ROOM_ID = 'fairy-grove'

const TOMATO_CANVAS = { width: 960, height: 540 } as const

const TOMATO_TOWER_POS = { x: 480, y: 230 } as const

const FAIRY_RING = { cx: 480, cy: 330, rx: 208, ry: 102 } as const

const OWL_DESK_POS = { x: 758, y: 152 } as const
const COFFEE_CAULDRON_POS = { x: 266, y: 156 } as const
const DOZING_MUSHROOM_POS = { x: 846, y: 428 } as const
const SIGNPOST_POS = { x: 112, y: 132 } as const

interface StumpSeatDef {
  readonly index: number
  readonly x: number
  readonly y: number
  readonly label: string
}

const STUMP_SEATS: readonly StumpSeatDef[] = [
  { index: 0, x: 256, y: 224, label: 'Moss Stump' },
  { index: 1, x: 710, y: 224, label: 'Dew Stump' },
  { index: 2, x: 172, y: 316, label: 'Fern Stump' },
  { index: 3, x: 788, y: 316, label: 'Acorn Stump' },
  { index: 4, x: 252, y: 420, label: 'Clover Stump' },
  { index: 5, x: 700, y: 420, label: 'Berry Stump' },
] as const

const SQUIRREL_DELIVERY_STUMPS: readonly number[] = [0, 2, 4] as const

const MUSHROOM_ENCOURAGEMENTS: readonly string[] = [
  'Stay focused, hero! 🍄',
  'One more tomato!',
  "Don't peek at the farm!",
  'The Tomato King believes in you! 👑',
  'Deep breath, crisp focus! ✨',
  'No sneaking out mid-sprint! 👀',
] as const

const FOCUS_PRESET_MINUTES = [25, 15] as const
const BREAK_PRESET_MINUTES = 5
const DEFAULT_FOCUS_MINUTES = 25
const MIN_FOCUS_MINUTES = 1
const MAX_FOCUS_MINUTES = 60
const MIN_BREAK_MINUTES = 1
const MAX_BREAK_MINUTES = 30
const SLACK_ALERT_TTL_MS = 8_000
const SEAT_EXIT_GRACE_MS = 3_000
const FINAL_PULSE_THRESHOLD_MS = 5 * 60 * 1000
const SESSION_TICK_MS = 1_000

const AVATAR_PALETTE: readonly number[] = [
  0xe74c3c, 0x3b82f6, 0x10b981, 0xf59e0b, 0x8b5cf6, 0xec4899,
] as const

interface TomatoCanvasLayout {
  scale: number
  left: number
  top: number
  compact: boolean
}

const tomatoCanvasLayout = (width: number, height: number): TomatoCanvasLayout => {
  const safeWidth = Math.max(1, width)
  const safeHeight = Math.max(1, height)
  const scale = Math.max(
    0.01,
    Math.min(safeWidth / TOMATO_CANVAS.width, safeHeight / TOMATO_CANVAS.height),
  )
  return {
    scale,
    left: (safeWidth - TOMATO_CANVAS.width * scale) / 2,
    top: (safeHeight - TOMATO_CANVAS.height * scale) / 2,
    compact: safeWidth < 680 || safeHeight < 400,
  }
}

export {
  AVATAR_PALETTE,
  BREAK_PRESET_MINUTES,
  COFFEE_CAULDRON_POS,
  DEFAULT_FOCUS_MINUTES,
  DOZING_MUSHROOM_POS,
  FAIRY_RING,
  FINAL_PULSE_THRESHOLD_MS,
  FOCUS_PRESET_MINUTES,
  MAX_BREAK_MINUTES,
  MAX_FOCUS_MINUTES,
  MIN_BREAK_MINUTES,
  MIN_FOCUS_MINUTES,
  MUSHROOM_ENCOURAGEMENTS,
  OWL_DESK_POS,
  SEAT_EXIT_GRACE_MS,
  SESSION_TICK_MS,
  SIGNPOST_POS,
  SLACK_ALERT_TTL_MS,
  SQUIRREL_DELIVERY_STUMPS,
  STUMP_SEATS,
  TOMATO_CANVAS,
  TOMATO_DEFAULT_ROOM_ID,
  TOMATO_PLUGIN_ID,
  TOMATO_TOWER_POS,
  tomatoCanvasLayout,
}
export type { StumpSeatDef, TomatoCanvasLayout }

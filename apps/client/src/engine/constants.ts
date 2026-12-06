import type { Facing, GridPosition, HexColor } from '@/shared/types.ts'

const WALL_SYMBOL = '#'
const FLOOR_SYMBOL = '.'
const SPAWN_SYMBOL = 'S'
const PORTAL_SYMBOL_PATTERN = /^[A-Z]$/

const FACING_DELTAS: Readonly<Record<Facing, GridPosition>> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
}

const DEFAULT_STEP_DURATION_MS = 150
const DEFAULT_REMOTE_SPEED_TILES_PER_SEC = 6.67
const DEFAULT_REMOTE_SNAP_TILES = 3
const DEFAULT_WALK_FRAME_MS = 120
const WALK_CYCLE_FRAMES = [0, 1, 0, 2] as const
const MS_PER_SECOND = 1000

const DEFAULT_ASSET_RESOLUTION = 1
const MAX_ASSET_RESOLUTION = 3
const DEFAULT_ANIMATION_REPEAT = -1
const NAMESPACE_SEPARATOR = ':'
const PHASER_FILTER_NEAREST = 1
const PHASER_LOAD_COMPLETE_EVENT = 'complete'
const PHASER_FILE_LOAD_ERROR_EVENT = 'loaderror'

const DEFAULT_HOST_BACKGROUND: HexColor = '#101820'
const MIN_CANVAS_SIZE_PX = 1
const SCENE_SHUTDOWN_EVENT = 'shutdown'

const DIRECTION_KEY_MAP: Readonly<Record<string, Facing>> = {
  arrowup: 'up',
  w: 'up',
  arrowdown: 'down',
  s: 'down',
  arrowleft: 'left',
  a: 'left',
  arrowright: 'right',
  d: 'right',
}

const EDITABLE_TAG_NAMES: ReadonlySet<string> = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

export {
  DEFAULT_ANIMATION_REPEAT,
  DEFAULT_ASSET_RESOLUTION,
  DEFAULT_HOST_BACKGROUND,
  DEFAULT_REMOTE_SNAP_TILES,
  DEFAULT_REMOTE_SPEED_TILES_PER_SEC,
  DEFAULT_STEP_DURATION_MS,
  DEFAULT_WALK_FRAME_MS,
  DIRECTION_KEY_MAP,
  EDITABLE_TAG_NAMES,
  FACING_DELTAS,
  FLOOR_SYMBOL,
  MAX_ASSET_RESOLUTION,
  MIN_CANVAS_SIZE_PX,
  MS_PER_SECOND,
  NAMESPACE_SEPARATOR,
  PHASER_FILE_LOAD_ERROR_EVENT,
  PHASER_FILTER_NEAREST,
  PHASER_LOAD_COMPLETE_EVENT,
  PORTAL_SYMBOL_PATTERN,
  SCENE_SHUTDOWN_EVENT,
  SPAWN_SYMBOL,
  WALK_CYCLE_FRAMES,
  WALL_SYMBOL,
}

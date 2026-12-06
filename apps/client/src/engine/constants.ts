import type { Facing, GridPosition } from '@/shared/types.ts'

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

export {
  DEFAULT_REMOTE_SNAP_TILES,
  DEFAULT_REMOTE_SPEED_TILES_PER_SEC,
  DEFAULT_STEP_DURATION_MS,
  DEFAULT_WALK_FRAME_MS,
  FACING_DELTAS,
  FLOOR_SYMBOL,
  MS_PER_SECOND,
  PORTAL_SYMBOL_PATTERN,
  SPAWN_SYMBOL,
  WALK_CYCLE_FRAMES,
  WALL_SYMBOL,
}

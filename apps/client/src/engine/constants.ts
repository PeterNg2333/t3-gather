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

export { FACING_DELTAS, FLOOR_SYMBOL, PORTAL_SYMBOL_PATTERN, SPAWN_SYMBOL, WALL_SYMBOL }

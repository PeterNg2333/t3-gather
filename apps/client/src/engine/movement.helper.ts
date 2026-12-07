import type { Facing, GridPosition } from '@/shared/types.ts'

type MoveDirection = Facing | 'up-left' | 'up-right' | 'down-left' | 'down-right'

const MOVE_DELTAS: Readonly<Record<MoveDirection, GridPosition>> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  'up-left': { x: -1, y: -1 },
  'up-right': { x: 1, y: -1 },
  'down-left': { x: -1, y: 1 },
  'down-right': { x: 1, y: 1 },
}

const moveDirection = ({ x, y }: GridPosition): MoveDirection | null => {
  const horizontal = x < 0 ? 'left' : x > 0 ? 'right' : null
  const vertical = y < 0 ? 'up' : y > 0 ? 'down' : null
  return horizontal && vertical ? `${vertical}-${horizontal}` : (horizontal ?? vertical)
}

const moveFacing = (direction: MoveDirection): Facing => {
  const { x, y } = MOVE_DELTAS[direction]
  return x < 0 ? 'left' : x > 0 ? 'right' : y < 0 ? 'up' : 'down'
}

export { MOVE_DELTAS, moveDirection, moveFacing }
export type { MoveDirection }

import type { Move } from './arena.dto.ts'
import { DIRECTIONS, HEIGHT, WIDTH } from './constants.ts'

const step = (cell: number, direction: Move): number | null => {
  const column = cell % WIDTH
  const row = Math.floor(cell / WIDTH)
  switch (direction) {
    case 'up':
      return row > 0 ? cell - WIDTH : null
    case 'down':
      return row < HEIGHT - 1 ? cell + WIDTH : null
    case 'left':
      return column > 0 ? cell - 1 : null
    case 'right':
      return column < WIDTH - 1 ? cell + 1 : null
  }
}

const neighbors = (cell: number) =>
  DIRECTIONS.flatMap((direction) => {
    const next = step(cell, direction)
    return next === null ? [] : [{ cell: next, direction }]
  })

const distance = (a: number, b: number) =>
  Math.abs((a % WIDTH) - (b % WIDTH)) + Math.abs(Math.floor(a / WIDTH) - Math.floor(b / WIDTH))

export { distance, neighbors, step }

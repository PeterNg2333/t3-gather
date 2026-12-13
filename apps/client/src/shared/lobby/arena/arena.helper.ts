import type { GridPosition } from '@/shared/types.ts'

const ARENA_ROWS = [
  'ggggg......ggggg',
  '###...#..#...###',
  '#######cc#######',
  '#####cccccc#####',
  '###c##cccc##c###',
  '###cccccccccc###',
  '#####ccccc######',
  '################',
  '...##########...',
] as const

const ARENA = {
  x: 16,
  y: 25,
  w: ARENA_ROWS[0].length,
  h: ARENA_ROWS.length,
  defaultHp: 100,
  minHp: 10,
  maxHp: 500,
  damage: 10,
  respawnMs: 3000,
} as const

const inArena = (point: GridPosition): boolean =>
  ARENA_ROWS[Math.round(point.y) - ARENA.y]?.[Math.round(point.x) - ARENA.x] === 'c'

const canFight = (arena: { hp: number } | undefined): boolean => arena !== undefined && arena.hp > 0

const validArenaHp = (value: number): boolean =>
  Number.isInteger(value) && value >= ARENA.minHp && value <= ARENA.maxHp

export { ARENA, ARENA_ROWS, canFight, inArena, validArenaHp }

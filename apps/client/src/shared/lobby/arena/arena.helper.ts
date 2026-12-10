import type { GridPosition } from '@/shared/types.ts'

const ARENA = {
  x: 11,
  y: 17,
  w: 10,
  h: 5,
  defaultHp: 100,
  minHp: 10,
  maxHp: 500,
  damage: 10,
  respawnMs: 3000,
} as const

const inArena = (point: GridPosition): boolean =>
  Math.round(point.x) >= ARENA.x &&
  Math.round(point.x) < ARENA.x + ARENA.w &&
  Math.round(point.y) >= ARENA.y &&
  Math.round(point.y) < ARENA.y + ARENA.h

const canFight = (arena: { hp: number } | undefined): boolean => arena !== undefined && arena.hp > 0

const validArenaHp = (value: number): boolean =>
  Number.isInteger(value) && value >= ARENA.minHp && value <= ARENA.maxHp

export { ARENA, canFight, inArena, validArenaHp }

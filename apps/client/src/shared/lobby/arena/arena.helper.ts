import type { GridPosition } from '@/shared/types.ts'

const STAGE = { x: 18, y: 27, w: 12, h: 6 } as const

const ARENA = {
  x: 16,
  y: 25,
  w: 16,
  h: 9,
  defaultHp: 100,
  minHp: 10,
  maxHp: 500,
  damage: 10,
  respawnMs: 3000,
} as const

const inArena = (point: GridPosition): boolean => {
  const x = Math.round(point.x) - STAGE.x
  const y = Math.round(point.y) - STAGE.y
  return x >= 0 && x < STAGE.w && y >= 0 && y < STAGE.h
}

const canFight = (arena: { hp: number } | undefined): boolean => arena !== undefined && arena.hp > 0

const validArenaHp = (value: number): boolean =>
  Number.isInteger(value) && value >= ARENA.minHp && value <= ARENA.maxHp

export { ARENA, STAGE, canFight, inArena, validArenaHp }

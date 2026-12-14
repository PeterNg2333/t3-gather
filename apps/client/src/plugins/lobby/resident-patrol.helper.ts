import { findPath } from '@/engine/pathfinding.helper.ts'
import type { MotionState, TilePoint, WorldMap } from '@/engine/types.ts'
import type { GridPosition } from '@/kernel/sdk.ts'
import { RESIDENT_RULES } from './resident-npcs.catalog.ts'

const WALK_FRAMES = [0, 1, 2, 1] as const

const residentPatrol = (world: WorldMap, route: readonly GridPosition[]): GridPosition[] => {
  const stops = route.filter((point) => world.isWalkable(point.x, point.y))
  const start = stops[0]
  if (!start) return []
  const path = [start]
  for (const target of [...stops.slice(1), start]) {
    const segment = findPath(world, path[path.length - 1], target)
    if (!segment) return [start]
    path.push(...segment)
  }
  return path
}

const residentMotion = (path: readonly GridPosition[], now: number): MotionState | null => {
  const start = path[0]
  if (!start) return null
  const stationary: MotionState = {
    px: start.x,
    py: start.y,
    facing: 'down',
    moving: false,
    frame: 0,
  }
  if (path.length < 2 || !Number.isFinite(now)) return stationary
  const stepMs = 1000 / RESIDENT_RULES.speed
  const walkingMs = (path.length - 1) * stepMs
  const cycleMs = walkingMs + RESIDENT_RULES.pauseMs
  const phase = ((now % cycleMs) + cycleMs) % cycleMs
  if (phase >= walkingMs) return stationary
  const index = Math.min(path.length - 2, Math.floor(phase / stepMs))
  const from = path[index]
  const to = path[index + 1]
  const progress = (phase % stepMs) / stepMs
  const dx = to.x - from.x
  const dy = to.y - from.y
  return {
    px: from.x + dx * progress,
    py: from.y + dy * progress,
    facing: dx > 0 ? 'right' : dx < 0 ? 'left' : dy > 0 ? 'down' : 'up',
    moving: true,
    frame: WALK_FRAMES[Math.floor(phase / RESIDENT_RULES.frameMs) % WALK_FRAMES.length],
  }
}

const residentLabelX = (
  label: TilePoint & { width: number; height: number },
  player: TilePoint | null,
  tileSize: number,
  previousX: number,
): number => {
  if (!player || label.y <= player.y - 2 * tileSize || label.y - label.height >= player.y)
    return label.x
  const dx = label.x - player.x
  const padding = tileSize * 0.6
  const clearance = label.width / 2 + padding
  if (Math.abs(dx) >= clearance) return label.x
  const side = Math.abs(dx) < padding ? previousX - player.x : dx
  return player.x + (side < 0 ? -clearance : clearance)
}

export { residentLabelX, residentMotion, residentPatrol }

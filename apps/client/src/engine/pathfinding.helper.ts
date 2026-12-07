import type { GridPosition } from '@/shared/types.ts'
import type { TileRect, WorldMap } from './types.ts'
import { MOVE_DELTAS, type MoveDirection } from './movement.helper.ts'

const keyOf = (point: GridPosition): string => `${point.x},${point.y}`

class TilePathSearch {
  private readonly queue: { point: GridPosition; cost: number }[]
  private readonly costs = new Map<string, number>()
  private readonly parents: Map<string, GridPosition | null>
  private readonly targets: Set<string>

  constructor(
    private readonly world: WorldMap,
    from: GridPosition,
    goals: readonly GridPosition[],
  ) {
    this.queue = [{ point: from, cost: 0 }]
    this.costs.set(keyOf(from), 0)
    this.parents = new Map([[keyOf(from), null]])
    this.targets = new Set(goals.map(keyOf))
  }

  find(): GridPosition[] | null {
    const start = this.queue[0].point
    if (!this.world.isWalkable(start.x, start.y)) return null
    while (this.queue.length > 0) {
      this.queue.sort((a, b) => a.cost - b.cost)
      const { point, cost } = this.queue.shift()!
      if (cost !== this.costs.get(keyOf(point))) continue
      if (this.targets.has(keyOf(point))) return this.trace(point)
      this.visitNeighbors(point, cost)
    }
    return null
  }

  private visitNeighbors(point: GridPosition, cost: number): void {
    for (const direction of Object.keys(MOVE_DELTAS) as MoveDirection[]) {
      const tile = this.world.step(point, direction)
      const nextCost = cost + Math.hypot(tile.x - point.x, tile.y - point.y)
      if (nextCost >= (this.costs.get(keyOf(tile)) ?? Infinity)) continue
      this.costs.set(keyOf(tile), nextCost)
      this.parents.set(keyOf(tile), point)
      this.queue.push({ point: tile, cost: nextCost })
    }
  }

  private trace(point: GridPosition): GridPosition[] {
    const path: GridPosition[] = []
    let current = point
    let previous = this.parents.get(keyOf(current))
    while (previous) {
      path.unshift(current)
      current = previous
      previous = this.parents.get(keyOf(current))
    }
    return path
  }
}

const findPath = (
  world: WorldMap,
  from: GridPosition,
  target: GridPosition,
): GridPosition[] | null => new TilePathSearch(world, from, [target]).find()

const findObjectApproach = (
  world: WorldMap,
  from: GridPosition,
  object: TileRect,
): GridPosition[] | null => {
  const edges: GridPosition[] = []
  for (let x = object.x; x < object.x + object.w; x += 1) {
    edges.push({ x, y: object.y - 1 }, { x, y: object.y + object.h })
  }
  for (let y = object.y; y < object.y + object.h; y += 1) {
    edges.push({ x: object.x - 1, y }, { x: object.x + object.w, y })
  }
  return new TilePathSearch(world, from, edges).find()
}

export { findObjectApproach, findPath }

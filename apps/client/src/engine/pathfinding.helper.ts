import type { GridPosition } from '@/shared/types.ts'
import type { TileRect, WorldMap } from './types.ts'

const keyOf = (point: GridPosition): string => `${point.x},${point.y}`

class TilePathSearch {
  private readonly queue: GridPosition[]
  private readonly parents: Map<string, GridPosition | null>
  private readonly targets: Set<string>

  constructor(
    private readonly world: WorldMap,
    from: GridPosition,
    goals: readonly GridPosition[],
  ) {
    this.queue = [from]
    this.parents = new Map([[keyOf(from), null]])
    this.targets = new Set(goals.map(keyOf))
  }

  find(): GridPosition[] | null {
    const start = this.queue[0]
    if (!this.world.isWalkable(start.x, start.y)) return null
    for (let index = 0; index < this.queue.length; index += 1) {
      const point = this.queue[index]
      if (this.targets.has(keyOf(point))) return this.trace(point)
      const { x, y } = point
      const neighbors = [
        { x: x - 1, y },
        { x: x + 1, y },
        { x, y: y - 1 },
        { x, y: y + 1 },
      ]
      const next = neighbors.filter(
        (tile) => this.world.isWalkable(tile.x, tile.y) && !this.parents.has(keyOf(tile)),
      )
      next.forEach((tile) => this.parents.set(keyOf(tile), point))
      this.queue.push(...next)
    }
    return null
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

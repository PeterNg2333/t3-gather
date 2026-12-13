import { LocalMotion } from '@/engine/interpolation.ts'
import { MOVE_DELTAS, moveDirection, type MoveDirection } from '@/engine/movement.helper.ts'
import { findObjectApproach, findPath } from '@/engine/pathfinding.helper.ts'
import type { MapObject, MotionState } from '@/engine/types.ts'
import type { World } from '@/engine/world.ts'
import type { Facing, GridPosition } from '@/kernel/sdk.ts'
import { inArena } from '@/shared/lobby/arena/arena.helper.ts'

interface NavigationRequest {
  tile: GridPosition
  object: MapObject | null
  approach?: GridPosition
}

class LobbyNavigation {
  private local: LocalMotion
  private route: GridPosition[] = []
  private request: NavigationRequest | null = null
  private waiting: NavigationRequest | null = null
  private keyboard: MoveDirection | null = null

  constructor(
    private readonly world: World,
    start: GridPosition,
    private readonly arrived: (object: MapObject) => void,
  ) {
    this.local = new LocalMotion(world, start)
    this.local.onStep(() => this.reachedTile())
  }

  get state(): MotionState {
    return this.local.state
  }
  get tile(): GridPosition {
    return this.local.tile
  }
  get target(): GridPosition | null {
    return (
      this.request?.approach ??
      this.request?.tile ??
      this.waiting?.approach ??
      this.waiting?.tile ??
      null
    )
  }

  walkTo(tile: GridPosition, object: MapObject | null, approach?: GridPosition): void {
    this.cancel()
    this.waiting = { tile, object, approach }
    const state = this.local.state
    const current = this.local.tile
    if (state.px === current.x && state.py === current.y) this.plan()
  }

  cancel(): void {
    this.keyboard = null
    this.route = []
    this.request = null
    this.waiting = null
    this.local.setDirection(null)
  }

  halt(): void {
    const { px, py, facing } = this.state
    this.teleport({ x: Math.round(px), y: Math.round(py) }, facing)
  }

  setMount(mount: MotionState['mount']): void {
    this.local.setMount(mount)
  }

  knockback(direction: GridPosition, tiles = 1): void {
    const heading = moveDirection({
      x: Math.abs(direction.x) < 0.4 ? 0 : direction.x,
      y: Math.abs(direction.y) < 0.4 ? 0 : direction.y,
    })
    if (!heading) return
    this.cancel()
    this.local.knockback(heading, tiles)
  }

  update(delta: number, keyboard: MoveDirection | null): MotionState {
    if (this.local.isKnockedBack) return this.local.update(delta)
    if (keyboard) this.cancel()
    this.keyboard = keyboard
    if (!this.request) this.local.setDirection(keyboard && this.walkDirection(keyboard))
    return this.local.update(delta)
  }

  private walkDirection(direction: MoveDirection): MoveDirection {
    const { x, y } = MOVE_DELTAS[direction]
    if (!x || !y) return direction
    const from = this.tile
    const horizontal = this.world.isWalkable(from.x + x, from.y)
    const vertical = this.world.isWalkable(from.x, from.y + y)
    if (horizontal && vertical && this.world.isWalkable(from.x + x, from.y + y)) return direction
    if (horizontal) return x > 0 ? 'right' : 'left'
    if (vertical) return y > 0 ? 'down' : 'up'
    return direction
  }

  face(facing: Facing): void {
    const tile = this.tile
    this.cancel()
    this.local = new LocalMotion(this.world, tile, { initialFacing: facing })
    this.local.onStep(() => this.reachedTile())
  }

  teleport(tile: GridPosition, facing: Facing = 'down'): boolean {
    if (!this.world.isWalkable(tile.x, tile.y)) return false
    const mount = this.local.state.mount
    this.cancel()
    this.local = new LocalMotion(this.world, tile, { initialFacing: facing })
    if (mount && !inArena(tile)) this.local.setMount(mount)
    this.local.onStep(() => this.reachedTile())
    return true
  }

  private plan(): void {
    const request = this.waiting
    this.waiting = null
    if (!request) return
    const { tile, object } = request
    const approach = request.approach ?? this.chairAt(object)
    const walkOn = !object?.solid && this.world.isWalkable(tile.x, tile.y)
    const path =
      object && !walkOn && !approach
        ? findObjectApproach(this.world, this.tile, object)
        : findPath(this.world, this.tile, approach ?? tile)
    if (!path) return
    this.request = request
    this.route = path
    this.advance()
  }

  private chairAt(object: MapObject | null): GridPosition | undefined {
    if (object?.interaction?.kind !== 'seat') return
    const seat = object.asset.startsWith('desk-')
      ? this.world.objectAt(object.x, object.y + object.h)
      : object
    if (seat?.asset === 'chair' && !seat.solid) return { x: seat.x, y: seat.y }
  }

  private reachedTile(): void {
    if (inArena(this.tile)) this.setMount(undefined)
    if (this.keyboard) return this.local.setDirection(this.walkDirection(this.keyboard))
    if (this.waiting) return this.plan()
    if (!this.request) return
    this.route.shift()
    this.advance()
  }

  private advance(): void {
    const next = this.route[0]
    this.local.setDirection(next ? this.directionTo(next) : null)
    if (next) return
    const object = this.request?.object
    this.request = null
    if (object) this.arrived(object)
  }

  private directionTo(to: GridPosition): MoveDirection | null {
    const from = this.tile
    return moveDirection({ x: to.x - from.x, y: to.y - from.y })
  }
}

export { LobbyNavigation }

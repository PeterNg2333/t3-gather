import { LocalMotion } from '@/engine/interpolation.ts'
import { findObjectApproach, findPath } from '@/engine/pathfinding.helper.ts'
import type { MapObject, MotionState } from '@/engine/types.ts'
import type { World } from '@/engine/world.ts'
import type { Facing, GridPosition } from '@/kernel/sdk.ts'

interface NavigationRequest {
  tile: GridPosition
  object: MapObject | null
}

class LobbyNavigation {
  private local: LocalMotion
  private route: GridPosition[] = []
  private request: NavigationRequest | null = null
  private waiting: NavigationRequest | null = null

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
    return this.request?.tile ?? this.waiting?.tile ?? null
  }

  walkTo(tile: GridPosition, object: MapObject | null): void {
    this.cancel()
    this.waiting = { tile, object }
    const state = this.local.state
    const current = this.local.tile
    if (state.px === current.x && state.py === current.y) this.plan()
  }

  cancel(): void {
    this.route = []
    this.request = null
    this.waiting = null
    this.local.setDirection(null)
  }

  update(delta: number, keyboard: Facing | null): MotionState {
    if (keyboard) this.cancel()
    if (keyboard) this.local.setDirection(keyboard)
    else if (!this.request) this.local.setDirection(null)
    this.local.update(delta)
    return this.local.state
  }

  face(facing: Facing): void {
    const tile = this.tile
    this.cancel()
    this.local = new LocalMotion(this.world, tile, { initialFacing: facing })
    this.local.onStep(() => this.reachedTile())
  }

  private plan(): void {
    const request = this.waiting
    this.waiting = null
    if (!request) return
    const path = request.object
      ? findObjectApproach(this.world, this.tile, request.object)
      : findPath(this.world, this.tile, request.tile)
    if (!path) return
    this.request = request
    this.route = path
    this.advance()
  }

  private reachedTile(): void {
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

  private directionTo(to: GridPosition): Facing {
    const from = this.tile
    if (to.x !== from.x) return to.x < from.x ? 'left' : 'right'
    return to.y < from.y ? 'up' : 'down'
  }
}

export { LobbyNavigation }

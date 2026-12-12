import type { Dispose, GridPosition, PositionSample } from '@/shared/types.ts'
import { WALK_CYCLE_FRAMES } from './constants.ts'
import { moveFacing, type MoveDirection } from './movement.helper.ts'
import type {
  LocalMotionOptions,
  MotionState,
  RemoteMotionOptions,
  StepListener,
  WalkFrame,
} from './types.ts'
import type { World } from './world.ts'

const MOTION_CONFIG = {
  stepDurationMs: 150,
  remoteSpeedTilesPerSec: 6.67,
  remoteSnapTiles: 3,
  walkFrameMs: 120,
  msPerSecond: 1000,
  mountedSpeedMultiplier: 1.35,
  riverFloorKey: 'floor-river',
  riverSpeedMultiplier: 0.75,
} as const

interface ActiveStep {
  from: GridPosition
  to: GridPosition
  elapsedMs: number
  durationMs: number
  knockback: boolean
  footFrame: 1 | 2
}

class LocalMotion {
  private readonly world: World
  private readonly stepDurationMs: number
  private readonly stepListeners = new Set<StepListener>()

  private currentTile: GridPosition
  private heldDirection: MoveDirection | null = null
  private activeStep: ActiveStep | null = null
  private nextFootFrame: 1 | 2 = 1
  private currentState: MotionState

  constructor(world: World, startTile: GridPosition, options: LocalMotionOptions = {}) {
    const stepMs = options.stepMs ?? MOTION_CONFIG.stepDurationMs
    if (stepMs <= 0) {
      throw new Error('LocalMotion: stepMs must be positive')
    }

    this.world = world
    this.stepDurationMs = stepMs
    this.currentTile = { x: startTile.x, y: startTile.y }
    this.currentState = {
      px: startTile.x,
      py: startTile.y,
      facing: options.initialFacing ?? 'down',
      moving: false,
      frame: 0,
    }
  }

  get tile(): GridPosition {
    return { x: this.currentTile.x, y: this.currentTile.y }
  }

  get state(): MotionState {
    return { ...this.currentState }
  }

  get isKnockedBack(): boolean {
    return this.activeStep?.knockback === true
  }

  setMount(mount: PositionSample['mount']): void {
    if (mount) this.currentState.mount = mount
    else delete this.currentState.mount
  }

  knockback(direction: MoveDirection, tiles = 1): void {
    this.heldDirection = null
    let target = this.currentTile
    let pushed = 0
    while (pushed < tiles) {
      const next = this.world.step(target, direction)
      if (next.x === target.x && next.y === target.y) break
      target = next
      pushed += 1
    }
    if (pushed === 0) return
    const from = { x: this.currentState.px, y: this.currentState.py }
    const steps = Math.ceil(Math.hypot(target.x - from.x, target.y - from.y) / 0.1)
    for (let index = 1; index <= steps; index += 1) {
      const x = Math.round(from.x + ((target.x - from.x) * index) / steps)
      const y = Math.round(from.y + ((target.y - from.y) * index) / steps)
      if (!this.world.isWalkable(x, y)) return
    }
    this.activeStep = {
      from,
      to: target,
      elapsedMs: 0,
      durationMs: 300 * pushed,
      knockback: true,
      footFrame: 1,
    }
  }

  setDirection(direction: MoveDirection | null): void {
    this.heldDirection = direction
  }

  onStep(listener: StepListener): Dispose {
    this.stepListeners.add(listener)
    return () => {
      this.stepListeners.delete(listener)
    }
  }

  update(deltaMs: number): MotionState {
    if (deltaMs <= 0) {
      return this.state
    }

    let remainingMs = deltaMs
    while (remainingMs > 0) {
      if (this.activeStep === null && !this.tryStartNextStep()) {
        this.setIdleState()
        break
      }

      remainingMs = this.advanceActiveStep(remainingMs)
    }

    return this.state
  }

  private tryStartNextStep(): boolean {
    if (this.heldDirection === null) {
      return false
    }

    this.currentState.facing = moveFacing(this.heldDirection)
    const nextTile = this.world.step(this.currentTile, this.heldDirection)
    const isBlocked = nextTile.x === this.currentTile.x && nextTile.y === this.currentTile.y

    if (isBlocked) {
      return false
    }

    const inRiver =
      this.world.floorAt(this.currentTile.x, this.currentTile.y) === MOTION_CONFIG.riverFloorKey ||
      this.world.floorAt(nextTile.x, nextTile.y) === MOTION_CONFIG.riverFloorKey
    const speedMultiplier =
      (this.currentState.mount ? MOTION_CONFIG.mountedSpeedMultiplier : 1) *
      (inRiver ? MOTION_CONFIG.riverSpeedMultiplier : 1)
    this.activeStep = {
      from: this.currentTile,
      to: nextTile,
      elapsedMs: 0,
      durationMs:
        (this.stepDurationMs *
          Math.hypot(nextTile.x - this.currentTile.x, nextTile.y - this.currentTile.y)) /
        speedMultiplier,
      knockback: false,
      footFrame: this.nextFootFrame,
    }
    this.nextFootFrame = this.nextFootFrame === 1 ? 2 : 1
    return true
  }

  private advanceActiveStep(remainingMs: number): number {
    const step = this.activeStep
    if (step === null) {
      return 0
    }

    const neededMs = step.durationMs - step.elapsedMs
    if (remainingMs < neededMs) {
      step.elapsedMs += remainingMs
      this.syncInterpolatedStep(step)
      return 0
    }

    this.completeStep(step)
    return remainingMs - neededMs
  }

  private syncInterpolatedStep(step: ActiveStep): void {
    const progress = step.elapsedMs / step.durationMs
    const frame: WalkFrame = progress < 0.5 ? step.footFrame : 0

    this.currentState = {
      ...this.currentState,
      px: step.from.x + (step.to.x - step.from.x) * progress,
      py: step.from.y + (step.to.y - step.from.y) * progress,
      facing: this.currentState.facing,
      moving: true,
      frame,
    }
  }

  private completeStep(step: ActiveStep): void {
    this.currentTile = { x: step.to.x, y: step.to.y }
    this.activeStep = null
    this.currentState = {
      ...this.currentState,
      px: this.currentTile.x,
      py: this.currentTile.y,
      facing: this.currentState.facing,
      moving: this.heldDirection !== null,
      frame: 0,
    }
    this.notifyStepListeners(this.currentTile)
  }

  private setIdleState(): void {
    this.currentState = {
      ...this.currentState,
      px: this.currentTile.x,
      py: this.currentTile.y,
      facing: this.currentState.facing,
      moving: false,
      frame: 0,
    }
  }

  private notifyStepListeners(reachedTile: GridPosition): void {
    const snapshot = Array.from(this.stepListeners)
    for (const listener of snapshot) {
      listener({ x: reachedTile.x, y: reachedTile.y })
    }
  }
}

class RemoteMotion {
  private readonly speedTilesPerSec: number
  private readonly snapTiles: number
  private readonly walkFrameMs: number

  private targetX: number
  private targetY: number
  private remoteMoving: boolean
  private lastSampleTime: number
  private walkElapsedMs = 0
  private currentState: MotionState

  constructor(initialSample: PositionSample, options: RemoteMotionOptions = {}) {
    const speedTilesPerSec = options.speedTilesPerSec ?? MOTION_CONFIG.remoteSpeedTilesPerSec
    const snapTiles = options.snapTiles ?? MOTION_CONFIG.remoteSnapTiles
    const walkFrameMs = options.walkFrameMs ?? MOTION_CONFIG.walkFrameMs

    if (speedTilesPerSec <= 0) {
      throw new Error('RemoteMotion: speedTilesPerSec must be positive')
    }
    if (snapTiles <= 0) {
      throw new Error('RemoteMotion: snapTiles must be positive')
    }
    if (walkFrameMs <= 0) {
      throw new Error('RemoteMotion: walkFrameMs must be positive')
    }

    this.speedTilesPerSec = speedTilesPerSec
    this.snapTiles = snapTiles
    this.walkFrameMs = walkFrameMs

    this.targetX = initialSample.x
    this.targetY = initialSample.y
    this.remoteMoving = initialSample.m
    this.lastSampleTime = initialSample.t
    this.currentState = {
      px: initialSample.x,
      py: initialSample.y,
      facing: initialSample.f,
      moving: initialSample.m,
      frame: 0,
      ...(initialSample.mount ? { mount: initialSample.mount } : {}),
    }
  }

  get state(): MotionState {
    return { ...this.currentState }
  }

  push(sample: PositionSample): void {
    if (sample.t < this.lastSampleTime) {
      return
    }

    this.lastSampleTime = sample.t
    this.targetX = sample.x
    this.targetY = sample.y
    this.remoteMoving = sample.m
    this.currentState.facing = sample.f
    if (sample.mount) this.currentState.mount = sample.mount
    else delete this.currentState.mount
  }

  update(deltaMs: number): MotionState {
    if (deltaMs <= 0) {
      return this.state
    }

    const deltaX = this.targetX - this.currentState.px
    const deltaY = this.targetY - this.currentState.py
    const distance = Math.hypot(deltaX, deltaY)

    this.moveTowardTarget(deltaX, deltaY, distance, deltaMs)
    this.updateAnimationState(deltaMs)

    return this.state
  }

  private moveTowardTarget(
    deltaX: number,
    deltaY: number,
    distance: number,
    deltaMs: number,
  ): void {
    if (distance === 0) {
      return
    }

    const speed = this.currentState.mount
      ? this.speedTilesPerSec * MOTION_CONFIG.mountedSpeedMultiplier
      : this.speedTilesPerSec
    const maxTravelDistance = (speed * deltaMs) / MOTION_CONFIG.msPerSecond
    if (distance > this.snapTiles || distance <= maxTravelDistance) {
      this.currentState.px = this.targetX
      this.currentState.py = this.targetY
      return
    }

    const travelRatio = maxTravelDistance / distance
    this.currentState.px += deltaX * travelRatio
    this.currentState.py += deltaY * travelRatio
  }

  private updateAnimationState(deltaMs: number): void {
    const isAtTarget =
      this.currentState.px === this.targetX && this.currentState.py === this.targetY
    const isAnimating = !isAtTarget || this.remoteMoving

    if (!isAnimating) {
      this.walkElapsedMs = 0
      this.currentState.moving = false
      this.currentState.frame = 0
      return
    }

    this.walkElapsedMs += deltaMs
    const cycleIndex = Math.floor(this.walkElapsedMs / this.walkFrameMs) % WALK_CYCLE_FRAMES.length
    this.currentState.moving = true
    this.currentState.frame = WALK_CYCLE_FRAMES[cycleIndex]
  }
}

export { LocalMotion, RemoteMotion }

import type { Dispose } from '@/shared/types.ts'
import {
  observeViewActivity,
  readViewActivity,
  type ViewActivity,
} from '@/shared/helpers/view-activity.helper.ts'
import {
  advanceAnimalTime,
  animalAnimation,
  reducedMotionPose,
  restingAnimalPose,
  type AnimalAnimation,
  type AnimalMotion,
} from '../scene/animal-animation.helper.ts'
import { createHoverHoldTracker, type HoverHoldTracker } from './animal-hover-hold.helper.ts'
import {
  paintAnimalPose,
  resolveAnimationState,
  type AnimalPoseTarget,
} from './animal-pose.helper.ts'

interface AnimatedAnimal {
  id: string
  motion: AnimalMotion
  paused: boolean
  resting?: boolean
}

interface AnimationActor extends AnimatedAnimal {
  button: AnimalPoseTarget
  elapsedMs: number
  restMs: number
  pose: AnimalAnimation
  painted?: AnimalAnimation
}

interface MediaQueryLike {
  readonly matches: boolean
  addEventListener(type: 'change', listener: () => void): void
  removeEventListener(type: 'change', listener: () => void): void
}

interface AnimalAnimatorDeps {
  now(): number
  requestFrame(callback: FrameRequestCallback): number
  cancelFrame(handle: number): void
  observeActivity(listener: (activity: ViewActivity) => void): Dispose
  readActivity(): ViewActivity
  matchReducedMotion(): MediaQueryLike
  createHoverHold(world: EventTarget): HoverHoldTracker
}

type AnimalRefCallback = (node: HTMLButtonElement | null) => (() => void) | void

const defaultDeps = (): AnimalAnimatorDeps => ({
  now: () => performance.now(),
  requestFrame: (callback) => window.requestAnimationFrame(callback),
  cancelFrame: (handle) => window.cancelAnimationFrame(handle),
  observeActivity: (listener) => observeViewActivity(listener),
  readActivity: () => readViewActivity(),
  matchReducedMotion: () => window.matchMedia('(prefers-reduced-motion: reduce)'),
  createHoverHold: (world) => createHoverHoldTracker(world),
})

const sameMotion = (left: AnimalMotion, right: AnimalMotion): boolean => {
  if (left.species !== right.species || left.seed !== right.seed || left.size !== right.size) {
    return false
  }
  if (left.anchorX !== right.anchorX || left.anchorY !== right.anchorY) {
    return false
  }
  if (left.travelX !== right.travelX || left.travelY !== right.travelY) {
    return false
  }
  return (
    left.direction === right.direction &&
    left.duration === right.duration &&
    left.delay === right.delay
  )
}

const sameAnimalSpec = (left: AnimatedAnimal, right: AnimatedAnimal): boolean =>
  left.paused === right.paused &&
  Boolean(left.resting) === Boolean(right.resting) &&
  sameMotion(left.motion, right.motion)

const buildActor = (
  animal: AnimatedAnimal,
  button: AnimalPoseTarget,
  previous?: AnimationActor,
): AnimationActor => {
  const elapsedMs = previous
    ? previous.elapsedMs * (animal.motion.duration / previous.motion.duration)
    : Math.max(0, -animal.motion.delay * 1000)
  const sameRoute =
    previous !== undefined &&
    previous.motion.travelX === animal.motion.travelX &&
    previous.motion.travelY === animal.motion.travelY
  return {
    ...animal,
    button,
    elapsedMs,
    restMs: previous?.restMs ?? 0,
    pose: sameRoute ? previous.pose : animalAnimation(animal.motion, elapsedMs),
    painted: previous?.button === button ? previous.painted : undefined,
  }
}

class AnimalAnimator {
  private readonly deps: AnimalAnimatorDeps
  private readonly specs = new Map<string, AnimatedAnimal>()
  private readonly elements = new Map<string, AnimalPoseTarget>()
  private readonly actors = new Map<string, AnimationActor>()
  private readonly refCache = new Map<string, AnimalRefCallback>()
  private readonly dragging = new Set<string>()
  private world: HTMLDivElement | null = null
  private frame: number | null = null
  private previousTime = 0
  private reducedMotionQuery: MediaQueryLike | null = null
  private hoverHold: HoverHoldTracker | null = null
  private detachEnvironment: (() => void) | null = null

  readonly worldRef = (node: HTMLDivElement | null): (() => void) | void => {
    if (!node) return
    return this.attach(node)
  }

  constructor(deps?: Partial<AnimalAnimatorDeps>) {
    this.deps = { ...defaultDeps(), ...deps }
  }

  worldElement(): HTMLDivElement | null {
    return this.world
  }

  elementRef(id: string): AnimalRefCallback {
    const cached = this.refCache.get(id)
    if (cached) return cached
    const callback: AnimalRefCallback = (node) => {
      if (!node) return
      return this.bindElement(id, node)
    }
    this.refCache.set(id, callback)
    return callback
  }

  attach(world: HTMLDivElement): () => void {
    this.detach()
    this.world = world
    const reduced = this.deps.matchReducedMotion()
    this.reducedMotionQuery = reduced
    const hoverHold = this.deps.createHoverHold(world)
    this.hoverHold = hoverHold
    const onEnvironmentChange = (): void => this.resume()
    reduced.addEventListener('change', onEnvironmentChange)
    this.reconcileAll()
    const stopActivity = this.deps.observeActivity(onEnvironmentChange)
    const cleanup = (): void => {
      if (this.world !== world) return
      this.cancelPendingFrame()
      reduced.removeEventListener('change', onEnvironmentChange)
      hoverHold.dispose()
      stopActivity()
      this.reducedMotionQuery = null
      this.hoverHold = null
      this.world = null
      this.detachEnvironment = null
    }
    this.detachEnvironment = cleanup
    return cleanup
  }

  bindElement(id: string, button: AnimalPoseTarget): () => void {
    this.elements.set(id, button)
    const spec = this.specs.get(id)
    if (spec) {
      this.actors.set(id, buildActor(spec, button, this.actors.get(id)))
      if (this.world) this.refresh()
    }
    return () => {
      if (this.elements.get(id) !== button) return
      this.elements.delete(id)
      this.actors.delete(id)
      this.specs.delete(id)
      this.refCache.delete(id)
      this.dragging.delete(id)
      if (this.actors.size === 0) this.cancelPendingFrame()
    }
  }

  syncAnimal(animal: AnimatedAnimal): void {
    const previousSpec = this.specs.get(animal.id)
    const button = this.elements.get(animal.id)
    const existingActor = this.actors.get(animal.id)
    if (previousSpec && sameAnimalSpec(previousSpec, animal) && existingActor?.button === button) {
      return
    }
    this.specs.set(animal.id, animal)
    if (button) {
      this.actors.set(animal.id, buildActor(animal, button, existingActor))
      if (this.world) this.refresh()
    }
  }

  sync(animals: readonly AnimatedAnimal[]): void {
    let changed = false
    const visible = new Set<string>()
    for (const animal of animals) {
      visible.add(animal.id)
      const previousSpec = this.specs.get(animal.id)
      const button = this.elements.get(animal.id)
      const existingActor = this.actors.get(animal.id)
      if (
        previousSpec &&
        sameAnimalSpec(previousSpec, animal) &&
        existingActor?.button === button
      ) {
        continue
      }
      this.specs.set(animal.id, animal)
      if (button) {
        this.actors.set(animal.id, buildActor(animal, button, existingActor))
      }
      changed = true
    }
    for (const id of Array.from(this.specs.keys())) {
      if (visible.has(id)) continue
      this.specs.delete(id)
      this.actors.delete(id)
      this.refCache.delete(id)
      this.dragging.delete(id)
      changed = true
    }
    if (changed && this.world) this.refresh()
  }

  setDragging(id: string, active: boolean): void {
    const had = this.dragging.has(id)
    if (had === active) return
    if (active) this.dragging.add(id)
    else this.dragging.delete(id)
    if (this.world) this.refresh()
  }

  private detach(): void {
    this.detachEnvironment?.()
  }

  private reconcileAll(): void {
    for (const [id, spec] of this.specs.entries()) {
      const button = this.elements.get(id)
      if (!button) continue
      this.actors.set(id, buildActor(spec, button, this.actors.get(id)))
    }
  }

  private isReducedMotion(): boolean {
    return this.reducedMotionQuery?.matches === true
  }

  private shouldTick(): boolean {
    return this.actors.size > 0 && this.deps.readActivity() === 'active' && !this.isReducedMotion()
  }

  private cancelPendingFrame(): void {
    if (this.frame === null) return
    this.deps.cancelFrame(this.frame)
    this.frame = null
  }

  private refresh(): void {
    if (this.frame === null) {
      this.resume()
      return
    }
    this.paint(0)
  }

  private resume(): void {
    this.cancelPendingFrame()
    this.previousTime = this.deps.now()
    this.paint(0)
    if (this.shouldTick()) {
      this.frame = this.deps.requestFrame(this.tick)
    }
  }

  private readonly tick = (timestamp: number): void => {
    this.frame = null
    this.paint(timestamp - this.previousTime)
    this.previousTime = timestamp
    if (this.shouldTick()) {
      this.frame = this.deps.requestFrame(this.tick)
    }
  }

  private paint(deltaMs: number): void {
    const reduced = this.isReducedMotion()
    const frozen = reduced || this.deps.readActivity() !== 'active'
    const held = this.hoverHold?.heldElement(this.deps.now()) ?? null
    for (const actor of this.actors.values()) {
      const dragged = this.dragging.has(actor.id) || Boolean(actor.button.dataset.dragging)
      const stopped = frozen || actor.paused || actor.button === held || dragged
      const resting = actor.resting === true
      actor.elapsedMs = advanceAnimalTime(actor.elapsedMs, deltaMs, stopped || resting)
      actor.restMs = advanceAnimalTime(actor.restMs, deltaMs, stopped || !resting)
      if (resting) {
        actor.pose = restingAnimalPose(animalAnimation(actor.motion, actor.elapsedMs), actor.restMs)
      } else if (!stopped) {
        actor.pose = animalAnimation(actor.motion, actor.elapsedMs)
      }
      const pose = reduced ? reducedMotionPose(actor.motion, resting) : actor.pose
      const state = resolveAnimationState(stopped, resting, pose)
      actor.painted = paintAnimalPose(actor.button, actor.motion, pose, state, actor.painted)
    }
  }
}

const createAnimalAnimator = (deps?: Partial<AnimalAnimatorDeps>): AnimalAnimator =>
  new AnimalAnimator(deps)

export { AnimalAnimator, createAnimalAnimator }
export type { AnimatedAnimal, AnimalAnimatorDeps, AnimalRefCallback, MediaQueryLike }

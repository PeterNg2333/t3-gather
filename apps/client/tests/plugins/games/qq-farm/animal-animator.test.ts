import { describe, expect, test } from 'vitest'
import type { ViewActivity } from '@/shared/helpers/view-activity.helper.ts'
import { animalPresentation } from '@/plugins/games/qq-farm/scene/farm-world.helper.ts'
import {
  createAnimalAnimator,
  type AnimatedAnimal,
  type MediaQueryLike,
} from '@/plugins/games/qq-farm/overlay/animal-animator.service.ts'
import type { AnimalPoseTarget } from '@/plugins/games/qq-farm/overlay/animal-pose.helper.ts'

const createFakeButton = (): AnimalPoseTarget & {
  properties: Map<string, string>
  setPropertyCalls: number
} => {
  const properties = new Map<string, string>()
  const button = {
    properties,
    setPropertyCalls: 0,
    style: {
      translate: '',
      zIndex: '',
      setProperty: (name: string, value: string) => {
        button.setPropertyCalls += 1
        properties.set(name, value)
      },
    },
    dataset: {} as DOMStringMap,
  }
  return button
}

const createAnimatorHarness = () => {
  let nowMs = 1000
  let activity: ViewActivity = 'active'
  let reducedMatches = false
  let heldTarget: HTMLElement | null = null
  let nextFrameId = 1
  const scheduled = new Map<number, FrameRequestCallback>()
  const activityListeners = new Set<(next: ViewActivity) => void>()
  const mediaListeners = new Set<() => void>()
  let hoverDisposed = 0

  const mediaQuery: MediaQueryLike = {
    get matches() {
      return reducedMatches
    },
    addEventListener: (_type, listener) => mediaListeners.add(listener),
    removeEventListener: (_type, listener) => mediaListeners.delete(listener),
  }

  const animator = createAnimalAnimator({
    now: () => nowMs,
    requestFrame: (callback) => {
      const id = nextFrameId++
      scheduled.set(id, callback)
      return id
    },
    cancelFrame: (id) => {
      scheduled.delete(id)
    },
    observeActivity: (listener) => {
      activityListeners.add(listener)
      listener(activity)
      return () => {
        activityListeners.delete(listener)
      }
    },
    readActivity: () => activity,
    matchReducedMotion: () => mediaQuery,
    createHoverHold: () => ({
      heldElement: () => heldTarget,
      dispose: () => {
        hoverDisposed += 1
      },
    }),
  })

  const stepFrame = (deltaMs: number): void => {
    nowMs += deltaMs
    const pending = [...scheduled.entries()]
    scheduled.clear()
    for (const [, callback] of pending) {
      callback(nowMs)
    }
  }

  const setReducedMotion = (next: boolean): void => {
    reducedMatches = next
    for (const listener of mediaListeners) listener()
  }

  const setActivity = (next: ViewActivity): void => {
    activity = next
    for (const listener of activityListeners) listener(next)
  }

  return {
    animator,
    stepFrame,
    setReducedMotion,
    setActivity,
    setHeld: (target: HTMLElement | null) => {
      heldTarget = target
    },
    pendingFrames: () => scheduled.size,
    hoverDisposed: () => hoverDisposed,
    mediaListenerCount: () => mediaListeners.size,
    activityListenerCount: () => activityListeners.size,
  }
}

const sampleAnimal = (overrides: Partial<AnimatedAnimal> = {}): AnimatedAnimal => ({
  id: 'a-0',
  motion: animalPresentation('cow', 'a-0', { x: 400, y: 360 }),
  paused: false,
  resting: false,
  ...overrides,
})

describe('AnimalAnimator', () => {
  test('paints on attach regardless of sync order and skips no-op syncs', () => {
    const harness = createAnimatorHarness()
    const button = createFakeButton()
    const world = {} as HTMLDivElement
    const animal = sampleAnimal()

    harness.animator.sync([animal])
    const unbind = harness.animator.bindElement(animal.id, button)
    const detach = harness.animator.attach(world)

    expect(button.dataset.animationState).toBeDefined()
    expect(harness.pendingFrames()).toBe(1)

    const writesAfterAttach = button.setPropertyCalls
    harness.animator.sync([sampleAnimal()])
    expect(button.setPropertyCalls).toBe(writesAfterAttach)

    harness.stepFrame(120)
    expect(harness.pendingFrames()).toBe(1)

    unbind()
    expect(harness.pendingFrames()).toBe(0)
    detach()
    expect(harness.hoverDisposed()).toBe(1)
    expect(harness.mediaListenerCount()).toBe(0)
    expect(harness.activityListenerCount()).toBe(0)
  })

  test('survives StrictMode double attach/detach via syncAnimal + bindElement cleanly', () => {
    const harness = createAnimatorHarness()
    const button = createFakeButton()
    const world = {} as HTMLDivElement
    const animal = sampleAnimal()

    harness.animator.syncAnimal(animal)
    const unbind1 = harness.animator.bindElement(animal.id, button)
    const detach1 = harness.animator.attach(world)

    detach1()
    unbind1()
    expect(harness.pendingFrames()).toBe(0)

    harness.animator.syncAnimal(animal)
    const unbind2 = harness.animator.bindElement(animal.id, button)
    const detach2 = harness.animator.attach(world)
    expect(harness.pendingFrames()).toBe(1)
    expect(button.dataset.animationState).toBeDefined()

    const writesBeforeNoOp = button.setPropertyCalls
    harness.animator.syncAnimal(sampleAnimal())
    expect(button.setPropertyCalls).toBe(writesBeforeNoOp)

    detach2()
    unbind2()
  })

  test('pauses under reduced motion, hover hold, dragging, and hidden view activity', () => {
    const harness = createAnimatorHarness()
    const button = createFakeButton()
    const world = {} as HTMLDivElement
    const animal = sampleAnimal()

    const unbind = harness.animator.bindElement(animal.id, button)
    const detach = harness.animator.attach(world)
    harness.animator.sync([animal])

    harness.animator.setDragging(animal.id, true)
    expect(button.dataset.animationState).toBe('paused')

    harness.animator.setDragging(animal.id, false)
    harness.setHeld(button as unknown as HTMLElement)
    harness.stepFrame(16)
    expect(button.dataset.animationState).toBe('paused')
    harness.setHeld(null)

    harness.setReducedMotion(true)
    expect(button.dataset.animationState).toBe('paused')
    expect(button.dataset.frame).toBe('0')
    expect(harness.pendingFrames()).toBe(0)

    harness.setReducedMotion(false)
    expect(harness.pendingFrames()).toBe(1)

    harness.setActivity('hidden')
    expect(button.dataset.animationState).toBe('paused')
    expect(harness.pendingFrames()).toBe(0)

    harness.setActivity('active')
    expect(harness.pendingFrames()).toBe(1)

    detach()
    unbind()
  })

  test('renders resting state on the action sheet when animal is unfed', () => {
    const harness = createAnimatorHarness()
    const button = createFakeButton()
    const world = {} as HTMLDivElement

    const unbind = harness.animator.bindElement('a-0', button)
    const detach = harness.animator.attach(world)
    harness.animator.sync([sampleAnimal({ resting: true })])

    expect(button.dataset.animationState).toBe('resting')
    expect(button.dataset.animationSheet).toBe('action')

    detach()
    unbind()
  })
})

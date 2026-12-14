const HOVER_HOLD_MS = 900

interface HoverHoldTracker {
  heldElement(now: number): HTMLElement | null
  dispose(): void
}

const createHoverHoldTracker = (
  world: EventTarget,
  now: () => number = () => performance.now(),
): HoverHoldTracker => {
  let hovered: HTMLElement | null = null
  let holdUntil = 0

  const onPointer = (event: Event): void => {
    const target = event.target
    hovered = target instanceof Element ? target.closest<HTMLElement>('[data-animal-id]') : null
    holdUntil = now() + HOVER_HOLD_MS
  }

  world.addEventListener('pointermove', onPointer)
  world.addEventListener('pointerdown', onPointer)

  return {
    heldElement: (timestamp) => (timestamp < holdUntil ? hovered : null),
    dispose: () => {
      world.removeEventListener('pointermove', onPointer)
      world.removeEventListener('pointerdown', onPointer)
      hovered = null
      holdUntil = 0
    },
  }
}

export { createHoverHoldTracker }
export type { HoverHoldTracker }

import { useCallback, useRef, type PointerEvent } from 'react'
import type { Enclosure } from '../model/types.ts'
import { FARM_CANVAS } from '../scene/canvas-layout.helper.ts'

interface ActiveDrag {
  id: number
  x: number
  y: number
  scale: number
  button: HTMLButtonElement
  world: HTMLElement
  onDragChange?: (active: boolean) => void
}

const DRAG_THRESHOLD_PX = 7

const releaseActiveDrag = (current: ActiveDrag, releaseCapture = true): void => {
  delete current.world.dataset.dragHome
  delete current.button.dataset.dragging
  current.button.style.removeProperty('--carry-x')
  current.button.style.removeProperty('--carry-y')
  if (releaseCapture && current.button.hasPointerCapture(current.id)) {
    current.button.releasePointerCapture(current.id)
  }
  current.onDragChange?.(false)
}

const useProduceDrag = (
  home: Enclosure,
  enabled: boolean,
  collect: () => void,
  onDragChange?: (active: boolean) => void,
) => {
  const drag = useRef<ActiveDrag | null>(null)
  const moved = useRef(false)

  const finishDrag = useCallback((releaseCapture: boolean): void => {
    const current = drag.current
    if (!current) return
    drag.current = null
    releaseActiveDrag(current, releaseCapture)
  }, [])

  const cancel = useCallback((): void => finishDrag(true), [finishDrag])

  const guardRef = useCallback(
    (node: HTMLElement | null): (() => void) | void => {
      if (!node) return
      if (!enabled) {
        cancel()
        return
      }
      return cancel
    },
    [enabled, cancel],
  )

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>): void => {
    if (!event.isPrimary || event.button !== 0) return
    moved.current = false
    if (!enabled) return
    const button = event.currentTarget
    const world = button.closest<HTMLElement>('.farm-production-world')
    if (!world) return
    const scale = world.getBoundingClientRect().width / FARM_CANVAS.width
    button.setPointerCapture(event.pointerId)
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      scale,
      world,
      button,
      onDragChange,
    }
  }

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>): void => {
    const current = drag.current
    if (!current || current.id !== event.pointerId) return
    const dx = event.clientX - current.x
    const dy = event.clientY - current.y
    if (!moved.current && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return
    if (!moved.current) {
      moved.current = true
      current.onDragChange?.(true)
    }
    current.world.dataset.dragHome = home
    current.button.dataset.dragging = 'true'
    current.button.style.setProperty('--carry-x', `${dx / current.scale}px`)
    current.button.style.setProperty('--carry-y', `${dy / current.scale}px`)
  }

  const onPointerUp = (event: PointerEvent<HTMLButtonElement>): void => {
    const current = drag.current
    if (!current || current.id !== event.pointerId) return
    const point = document.elementFromPoint(event.clientX, event.clientY)
    const target = point?.closest<HTMLElement>('[data-home]')
    finishDrag(false)
    if (
      enabled &&
      moved.current &&
      target?.dataset.home === home &&
      current.world.contains(target)
    ) {
      collect()
    }
  }

  return {
    guardRef,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onLostPointerCapture: cancel,
      onPointerCancel: cancel,
    },
    didDrag: () => moved.current,
  }
}

export { useProduceDrag }

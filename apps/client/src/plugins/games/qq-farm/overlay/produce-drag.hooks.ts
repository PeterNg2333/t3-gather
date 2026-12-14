import { useEffect, useRef, type PointerEvent } from 'react'
import type { Enclosure } from '../model/types.ts'
import { FARM_CANVAS } from '../scene/canvas-layout.helper.ts'

interface Drag {
  id: number
  x: number
  y: number
  scale: number
  button: HTMLButtonElement
  world: HTMLElement
}

const useProduceDrag = (home: Enclosure, enabled: boolean, collect: () => void) => {
  const drag = useRef<Drag | null>(null)
  const moved = useRef(false)
  const cancel = () => {
    const current = drag.current
    if (!current) return
    drag.current = null
    delete current.world.dataset.dragHome
    delete current.button.dataset.dragging
    current.button.style.removeProperty('--carry-x')
    current.button.style.removeProperty('--carry-y')
    if (current.button.hasPointerCapture(current.id))
      current.button.releasePointerCapture(current.id)
  }
  useEffect(() => cancel, [enabled])
  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (!event.isPrimary || event.button !== 0) return
    moved.current = false
    if (!enabled) return
    const button = event.currentTarget
    const world = button.closest<HTMLElement>('.farm-production-world')
    if (!world) return
    const scale = world.getBoundingClientRect().width / FARM_CANVAS.width
    button.setPointerCapture(event.pointerId)
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, scale, world, button }
  }
  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current
    if (!current || current.id !== event.pointerId) return
    const dx = event.clientX - current.x
    const dy = event.clientY - current.y
    if (!moved.current && Math.hypot(dx, dy) < 7) return
    moved.current = true
    current.world.dataset.dragHome = home
    current.button.dataset.dragging = 'true'
    current.button.style.setProperty('--carry-x', `${dx / current.scale}px`)
    current.button.style.setProperty('--carry-y', `${dy / current.scale}px`)
  }
  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current
    if (!current || current.id !== event.pointerId) return
    const point = document.elementFromPoint(event.clientX, event.clientY)
    const target = point?.closest<HTMLElement>('[data-home]')
    cancel()
    if (enabled && moved.current && target?.dataset.home === home && current.world.contains(target))
      collect()
  }
  return {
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

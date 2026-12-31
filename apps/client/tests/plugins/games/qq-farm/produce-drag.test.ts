import { createElement, type PointerEvent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { useProduceDrag } from '@/plugins/games/qq-farm/overlay/produce-drag.hooks.ts'

interface FakeWorld {
  dataset: Record<string, string | undefined>
  getBoundingClientRect: () => { width: number }
  contains: (target: unknown) => boolean
}

interface FakeButton {
  dataset: Record<string, string | undefined>
  style: {
    setProperty: ReturnType<typeof vi.fn>
    removeProperty: ReturnType<typeof vi.fn>
  }
  closest: (selector: string) => FakeWorld | null
  setPointerCapture: ReturnType<typeof vi.fn>
  releasePointerCapture: ReturnType<typeof vi.fn>
  hasPointerCapture: (id: number) => boolean
}

const createPointerHarness = (dropHome?: string) => {
  const captured = new Set<number>()
  const dropTarget = dropHome ? { dataset: { home: dropHome } } : null
  const world: FakeWorld = {
    dataset: {},
    getBoundingClientRect: () => ({ width: 1280 }),
    contains: (target) => target === dropTarget,
  }
  const button: FakeButton = {
    dataset: {},
    style: { setProperty: vi.fn(), removeProperty: vi.fn() },
    closest: (selector) => (selector === '.farm-production-world' ? world : null),
    setPointerCapture: vi.fn((id: number) => {
      captured.add(id)
    }),
    releasePointerCapture: vi.fn((id: number) => {
      captured.delete(id)
    }),
    hasPointerCapture: (id: number) => captured.has(id),
  }
  vi.stubGlobal('document', {
    elementFromPoint: () =>
      dropTarget
        ? { closest: (selector: string) => (selector === '[data-home]' ? dropTarget : null) }
        : null,
  })
  return { world, button, captured }
}

const renderHook = (
  enabled: boolean,
  collect: () => void,
  onDragChange?: (active: boolean) => void,
) => {
  let result!: ReturnType<typeof useProduceDrag>
  const Probe = () => {
    result = useProduceDrag('pen', enabled, collect, onDragChange)
    return null
  }
  renderToStaticMarkup(createElement(Probe))
  return result
}

const pointerEvent = (button: FakeButton, x: number, y: number, pointerId = 7) =>
  ({
    isPrimary: true,
    button: 0,
    pointerId,
    clientX: x,
    clientY: y,
    currentTarget: button,
  }) as unknown as PointerEvent<HTMLButtonElement>

describe('useProduceDrag', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  test('keeps pointer capture until browser click completes on pointerup and collects valid drops', () => {
    const collect = vi.fn()
    const onDragChange = vi.fn()
    const { button, world } = createPointerHarness('pen')
    const hook = renderHook(true, collect, onDragChange)

    hook.handlers.onPointerDown(pointerEvent(button, 100, 100))
    expect(button.setPointerCapture).toHaveBeenCalledWith(7)

    hook.handlers.onPointerUp(pointerEvent(button, 100, 100))
    expect(hook.didDrag()).toBe(false)
    expect(button.releasePointerCapture).not.toHaveBeenCalled()
    expect(collect).not.toHaveBeenCalled()

    hook.handlers.onPointerDown(pointerEvent(button, 100, 100, 9))
    hook.handlers.onPointerMove(pointerEvent(button, 120, 100, 9))
    expect(hook.didDrag()).toBe(true)
    expect(world.dataset.dragHome).toBe('pen')
    expect(button.dataset.dragging).toBe('true')

    hook.handlers.onPointerUp(pointerEvent(button, 120, 100, 9))
    expect(collect).toHaveBeenCalledTimes(1)
    expect(world.dataset.dragHome).toBeUndefined()
    expect(button.dataset.dragging).toBeUndefined()
    expect(button.releasePointerCapture).not.toHaveBeenCalled()
    expect(onDragChange).toHaveBeenLastCalledWith(false)
  })

  test('releases pointer capture on cancel and survives guardRef attach, detach, attach', () => {
    const collect = vi.fn()
    const { button } = createPointerHarness()
    const hook = renderHook(true, collect)
    const node = {} as HTMLElement

    const detachFirst = hook.guardRef(node)
    hook.handlers.onPointerDown(pointerEvent(button, 50, 50, 3))
    expect(button.hasPointerCapture(3)).toBe(true)
    detachFirst?.()
    expect(button.releasePointerCapture).toHaveBeenCalledWith(3)

    const detachSecond = hook.guardRef(node)
    hook.handlers.onPointerDown(pointerEvent(button, 50, 50, 4))
    hook.handlers.onPointerCancel()
    expect(button.releasePointerCapture).toHaveBeenCalledWith(4)
    detachSecond?.()
  })
})

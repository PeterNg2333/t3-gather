import type Phaser from 'phaser'
import { describe, expect, test, vi } from 'vitest'
import { DirectionInput, type KeyboardEventSource } from '@/engine/input.ts'

const createFakeEventSource = () => {
  const listeners = new Map<string, Set<EventListener>>()

  const eventSource: KeyboardEventSource = {
    addEventListener: vi.fn((type: string, listener: EventListener) => {
      let set = listeners.get(type)
      if (!set) {
        set = new Set()
        listeners.set(type, set)
      }
      set.add(listener)
    }),
    removeEventListener: vi.fn((type: string, listener: EventListener) => {
      listeners.get(type)?.delete(listener)
    }),
  }

  const dispatch = (type: string, payload: Partial<KeyboardEvent> = {}) => {
    const event = {
      key: '',
      repeat: false,
      target: null,
      ...payload,
    } as KeyboardEvent

    for (const listener of Array.from(listeners.get(type) ?? [])) {
      listener(event)
    }
  }

  return { eventSource, dispatch }
}

const createFakeScene = () => {
  const disableGlobalCapture = vi.fn()
  const shutdownListeners = new Set<() => void>()

  const scene = {
    input: {
      keyboard: { disableGlobalCapture },
    },
    events: {
      once: vi.fn((eventName: string, listener: () => void) => {
        if (eventName === 'shutdown') {
          shutdownListeners.add(listener)
        }
      }),
      off: vi.fn((eventName: string, listener: () => void) => {
        if (eventName === 'shutdown') {
          shutdownListeners.delete(listener)
        }
      }),
    },
  } as unknown as Phaser.Scene

  const triggerShutdown = () => {
    for (const listener of Array.from(shutdownListeners)) {
      shutdownListeners.delete(listener)
      listener()
    }
  }

  return { scene, disableGlobalCapture, triggerShutdown }
}

describe('DirectionInput', () => {
  test('opposite keys cancel without doubling aliases', () => {
    const { scene } = createFakeScene()
    const { eventSource, dispatch } = createFakeEventSource()
    const input = new DirectionInput(scene, eventSource)
    for (const key of ['w', 'ArrowUp', 's', 'd']) dispatch('keydown', { key })
    expect(input.direction()).toBe('right')
    dispatch('keydown', { key: 'a' })
    expect(input.direction()).toBeNull()
    input.destroy()
  })
  test('combines WASD and Arrow keys into diagonal movement', () => {
    const { scene, disableGlobalCapture } = createFakeScene()
    const { eventSource, dispatch } = createFakeEventSource()
    const input = new DirectionInput(scene, eventSource)

    expect(disableGlobalCapture).toHaveBeenCalledOnce()
    expect(input.direction()).toBeNull()

    dispatch('keydown', { key: 'd' })
    expect(input.direction()).toBe('right')

    dispatch('keydown', { key: 'ArrowDown' })
    expect(input.direction()).toBe('down-right')

    dispatch('keyup', { key: 'ArrowDown' })
    expect(input.direction()).toBe('right')

    dispatch('keyup', { key: 'd' })
    expect(input.direction()).toBeNull()
  })

  test('keeps moving when one of two keys for the same direction is released', () => {
    const { scene } = createFakeScene()
    const { eventSource, dispatch } = createFakeEventSource()
    const input = new DirectionInput(scene, eventSource)

    dispatch('keydown', { key: 'W' })
    dispatch('keydown', { key: 'ArrowUp' })
    dispatch('keyup', { key: 'w' })

    expect(input.direction()).toBe('up')
    dispatch('keyup', { key: 'ArrowUp' })
    expect(input.direction()).toBeNull()
  })

  test('fires onPress once per non-repeating key press and supports unsubscribe', () => {
    const { scene } = createFakeScene()
    const { eventSource, dispatch } = createFakeEventSource()
    const input = new DirectionInput(scene, eventSource)
    const onThemeToggle = vi.fn()
    const unsubscribe = input.onPress('T', onThemeToggle)

    dispatch('keydown', { key: 't', repeat: false })
    dispatch('keydown', { key: 't', repeat: true })
    expect(onThemeToggle).toHaveBeenCalledOnce()

    unsubscribe()
    dispatch('keydown', { key: 'T', repeat: false })
    expect(onThemeToggle).toHaveBeenCalledOnce()
  })

  test('ignores keys while focus is in editable elements', () => {
    const { scene } = createFakeScene()
    const { eventSource, dispatch } = createFakeEventSource()
    const input = new DirectionInput(scene, eventSource)
    const onAction = vi.fn()
    input.onPress('t', onAction)

    dispatch('keydown', { key: 'w', target: { tagName: 'INPUT' } as unknown as EventTarget })
    dispatch('keydown', { key: 'a', target: { tagName: 'TEXTAREA' } as unknown as EventTarget })
    dispatch('keydown', { key: 's', target: { tagName: 'SELECT' } as unknown as EventTarget })
    dispatch('keydown', {
      key: 't',
      target: { tagName: 'DIV', isContentEditable: true } as unknown as EventTarget,
    })

    expect(input.direction()).toBeNull()
    expect(onAction).not.toHaveBeenCalled()
  })

  test('clears held keys on window blur and cleans up on scene shutdown or destroy', () => {
    const { scene, triggerShutdown } = createFakeScene()
    const { eventSource, dispatch } = createFakeEventSource()
    const input = new DirectionInput(scene, eventSource)
    const onAction = vi.fn()
    input.onPress('e', onAction)

    dispatch('keydown', { key: 'ArrowRight' })
    expect(input.direction()).toBe('right')

    dispatch('blur')
    expect(input.direction()).toBeNull()

    triggerShutdown()
    input.destroy()

    dispatch('keydown', { key: 'ArrowLeft' })
    dispatch('keydown', { key: 'e' })
    expect(input.direction()).toBeNull()
    expect(onAction).not.toHaveBeenCalled()
  })
})

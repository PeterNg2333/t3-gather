import { afterEach, describe, expect, test, vi } from 'vitest'
import { createEventBus } from '@/kernel/sdk.ts'
import type { FarmChannel } from '@/plugins/games/qq-farm/channel.types.ts'
import { createPastureEffectStore } from '@/plugins/games/qq-farm/overlay/pasture-effect.store.ts'

afterEach(() => {
  vi.useRealTimers()
})

describe('createPastureEffectStore', () => {
  test('clears selected animal on collect feedback, shows effect, and auto-expires after 1500ms', () => {
    vi.useFakeTimers()
    const channel = createEventBus<FarmChannel>()
    const controller = createPastureEffectStore(channel)
    const unsubscribe = controller.subscribe(() => {})

    controller.select({ kind: 'animal', id: 'a-0', point: { x: 200, y: 300 } })
    const action = { type: 'collect-pasture' as const, animalId: 'a-0' }
    controller.beginCollection({
      action,
      origins: new Map([['a-0', { x: 220, y: 310 }]]),
      fallback: { x: 640, y: 320 },
    })

    channel.emit('farm:feedback', {
      action,
      result: {
        message: 'Collected milk',
        tone: 'success',
        pastureRewards: [{ animalId: 'a-0', product: 'milk', quantity: 2 }],
      },
    })

    expect(controller.getState().selected).toBeNull()
    expect(controller.getState().effect?.points).toEqual([
      { x: 220, y: 310, asset: 'byproduct-milk', quantity: 2 },
    ])

    vi.advanceTimersByTime(1499)
    expect(controller.getState().effect).not.toBeNull()
    vi.advanceTimersByTime(1)
    expect(controller.getState().effect).toBeNull()

    unsubscribe()
  })

  test('preserves selected animal on visitor steal feedback and cleans up channel listener on unsubscribe', () => {
    const channel = createEventBus<FarmChannel>()
    const controller = createPastureEffectStore(channel)
    const unsubscribe = controller.subscribe(() => {})

    controller.select({ kind: 'animal', id: 'a-0', point: { x: 200, y: 300 } })
    const stealAction = { type: 'steal-pasture' as const, ownerId: 'bob', animalId: 'a-0' }
    channel.emit('farm:feedback', {
      action: stealAction,
      result: {
        message: 'Stole milk',
        tone: 'success',
        pastureRewards: [{ animalId: 'a-0', product: 'milk', quantity: 1 }],
      },
    })
    expect(controller.getState().selected?.kind).toBe('animal')

    unsubscribe()
    controller.showHazardEffect(
      { type: 'sweep-poop', slot: 0, countBefore: 1, slotsBefore: [0], clearedAt: 0 },
      { x: 100, y: 100, asset: 'tool-broom' },
    )
    const key = controller.getState().effect!.key
    controller.finish(key)
    expect(controller.getState().effect).toBeNull()
  })
})

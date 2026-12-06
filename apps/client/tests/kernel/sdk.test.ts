import { describe, expect, expectTypeOf, test, vi } from 'vitest'
import { createKernel, defineGame, type GameRuntimeContext } from '@/kernel/sdk.ts'

describe('createKernel', () => {
  test('the host and plugins share one event bus', () => {
    const { events, host } = createKernel({ initialSkinId: 'default' })
    const listener = vi.fn()
    events.on('ui:toast', listener)

    host.toast('main', 'Ready')
    expect(listener).toHaveBeenCalledWith({
      message: 'Ready',
      tone: 'info',
      durationMs: 4000,
      source: 'main',
    })
  })
})

describe('defineGame', () => {
  test('ties the scene and the overlay to the same channel events', () => {
    interface ShopChannel {
      buy: { item: string }
      coins: { total: number }
    }
    const game = defineGame<ShopChannel>({
      kind: 'game',
      id: 'shop',
      name: 'Shop',
      icon: '🛒',
      defaultRoomId: 'main',
      layout: 'scene',
      load: async () => ({
        mount: (_container, runtime) => {
          expectTypeOf(runtime).toEqualTypeOf<GameRuntimeContext<ShopChannel>>()
          runtime.channel.emit('coins', { total: 3 })
          return () => {}
        },
      }),
    })
    expect(game.id).toBe('shop')
  })
})

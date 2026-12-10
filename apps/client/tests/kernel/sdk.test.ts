import { describe, expect, expectTypeOf, test, vi } from 'vitest'
import * as z from 'zod/mini'
import {
  createKernel,
  defineGame,
  toPartKey,
  type GameRuntimeContext,
  type PartitionedRoom,
} from '@/kernel/sdk.ts'
import { createFakeSession } from '@tests/kernel/host/session.fixture.ts'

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

  test('publishes T3 activity through the current session and stops after disposal', () => {
    const fake = createFakeSession()
    const kernel = createKernel({ initialSkinId: 'default', session: fake.readable })
    expect(fake.presence.setT3Activity).toHaveBeenLastCalledWith(false)

    kernel.events.emit('t3:activity', { active: true, at: 1 })
    expect(fake.presence.setT3Activity).toHaveBeenLastCalledWith(true)
    fake.signOut()
    kernel.events.emit('t3:activity', { active: false, at: 2 })
    expect(fake.presence.setT3Activity).toHaveBeenCalledTimes(2)
    fake.signIn()
    expect(fake.presence.setT3Activity).toHaveBeenLastCalledWith(false)

    kernel.dispose()
    kernel.events.emit('t3:activity', { active: true, at: 3 })
    expect(fake.presence.setT3Activity).toHaveBeenCalledTimes(3)
  })

  test('reports a failed T3 presence write without an unhandled rejection', async () => {
    const fake = createFakeSession()
    const kernel = createKernel({ initialSkinId: 'default', session: fake.readable })
    const error = new Error('Disconnected')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    fake.presence.setT3Activity.mockRejectedValueOnce(error)
    kernel.events.emit('t3:activity', { active: true, at: 1 })
    await Promise.resolve()
    expect(warn).toHaveBeenCalledWith('T3 activity presence failed', error)
    warn.mockRestore()
    kernel.dispose()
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

  test('defineGame exposes runtime.room only when the sync manifest declares a room', () => {
    const BoardSchema = z.object({ round: z.number() })
    const PartSchema = z.object({ coins: z.number() })
    const game = defineGame({
      kind: 'game',
      id: 'table',
      name: 'Table',
      icon: 'T',
      defaultRoomId: 'main',
      layout: 'scene',
      sync: {
        archetype: 'turn-based',
        room: {
          schemaVersion: 1,
          board: BoardSchema,
          part: PartSchema,
          emptyBoard: () => ({ round: 0 }),
          maxParts: 8,
          partWriters: 'any-member',
        },
      },
      load: async () => ({
        mount: (_container, runtime) => {
          expectTypeOf(runtime.room).toEqualTypeOf<
            PartitionedRoom<{ round: number }, { coins: number }>
          >()
          void runtime.room.transact([toPartKey(runtime.me.uid)], (view) => ({
            board: { round: view.board.round + 1 },
          }))
          return () => {}
        },
      }),
    })
    const plain = defineGame({
      kind: 'game',
      id: 'plain',
      name: 'Plain',
      icon: 'P',
      defaultRoomId: 'main',
      layout: 'scene',
      load: async () => ({
        mount: (_container, runtime) => {
          expectTypeOf(runtime).not.toHaveProperty('room')
          return () => {}
        },
      }),
    })
    expect([game.sync?.archetype, plain.sync]).toEqual(['turn-based', undefined])
  })
})

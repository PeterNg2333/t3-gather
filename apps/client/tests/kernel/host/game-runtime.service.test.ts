import * as z from 'zod/mini'
import { describe, expect, test, vi } from 'vitest'
import { createKernel, type AnyGamePlugin } from '@/kernel/sdk.ts'
import { createFakeSession } from './session.fixture.ts'

const farm: AnyGamePlugin = {
  kind: 'game',
  id: 'qq-farm',
  name: 'Farm',
  icon: 'F',
  defaultRoomId: 'team-farm',
  layout: 'scene',
  load: async () => ({ mount: () => () => {} }),
}

const bootKernel = () => {
  const fake = createFakeSession('alice')
  const kernel = createKernel({ initialSkinId: 'default', session: fake.readable })
  kernel.host.boot([farm])
  return { fake, kernel }
}

describe('GameRuntimeService', () => {
  test('builds a runtime bound to the session, room, and visited player', async () => {
    const { fake, kernel } = bootKernel()
    const runtime = kernel.games.create({ gameId: 'qq-farm', roomId: 'team-farm', playerId: 'bob' })

    expect(runtime?.me.uid).toBe('alice')
    expect(runtime?.location).toEqual({ gameId: 'qq-farm', roomId: 'team-farm', playerId: 'bob' })
    expect(runtime?.now()).toBe(1_000)
    runtime?.openRoom('team-farm')
    expect(fake.data.openGameRoom).toHaveBeenCalledWith('qq-farm', 'team-farm')
    await runtime?.actions.invite('bob')
    expect(fake.data.add).toHaveBeenCalledWith(
      { collection: 'invitations' },
      expect.objectContaining({ fromUid: 'alice', toUid: 'bob', status: 'pending' }),
    )
  })

  test('routes actions through the host and keeps kernel-owned events closed', () => {
    const { kernel } = bootKernel()
    const runtime = kernel.games.create({ gameId: 'qq-farm', roomId: 'team-farm' })!
    const toasts = vi.fn()
    const launches = vi.fn()
    const dms = vi.fn()
    kernel.events.on('ui:toast', toasts)
    kernel.events.on('game:launch', launches)
    kernel.events.on('chat:open-dm', dms)

    runtime.events.emit('game:launch', { gameId: 'qq-farm', roomId: 'x' })
    runtime.actions.chat('bob')
    runtime.actions.toast('Harvested')
    runtime.actions.visit('bob')

    expect(launches).toHaveBeenCalledTimes(1)
    expect(kernel.host.getState().activeGame).toEqual({
      gameId: 'qq-farm',
      roomId: 'team-farm',
      playerId: 'bob',
    })
    expect(dms).toHaveBeenCalledWith({ uid: 'bob' })
    expect(toasts).toHaveBeenCalledWith(expect.objectContaining({ source: 'qq-farm' }))
  })

  test('moves presence into the game and back, and exits on sign-out', () => {
    const { fake, kernel } = bootKernel()

    kernel.host.launchGame('qq-farm', 'team-farm')
    expect(fake.presence.setInGame).toHaveBeenLastCalledWith(true)
    expect(fake.presence.setLocation).toHaveBeenLastCalledWith({
      area: 'game',
      gameId: 'qq-farm',
      roomId: 'team-farm',
    })

    kernel.host.exitGame()
    expect(fake.presence.setInGame).toHaveBeenLastCalledWith(false)
    expect(fake.presence.setLocation).toHaveBeenLastCalledWith({ area: 'lobby' })

    kernel.host.launchGame('qq-farm', 'team-farm')
    fake.signOut()
    expect(kernel.host.getState().activeGame).toBeNull()
    expect(kernel.games.create({ gameId: 'qq-farm', roomId: 'team-farm' })).toBeNull()
  })

  test('launching a farm visit dismisses the originating panel dialog', () => {
    const { kernel } = bootKernel()
    kernel.host.toggleSidebar('people')
    kernel.host.launchGame('qq-farm', 'team-farm', 'bob')
    expect(kernel.host.getState().sidebar).toBeNull()
    kernel.dispose()
  })

  test('game actions publish short activity only for the current runtime and session', () => {
    const { fake, kernel } = bootKernel()
    kernel.host.launchGame('qq-farm', 'team-farm')
    const active = kernel.host.getState().activeGame!
    const runtime = kernel.games.create(active)!
    fake.presence.setLocation.mockClear()
    runtime.actions.activity('plant')
    expect(fake.presence.setLocation).toHaveBeenLastCalledWith({
      area: 'game',
      gameId: 'qq-farm',
      roomId: 'team-farm',
      activity: { action: 'plant', until: 9000 },
    })
    runtime.actions.activity('water', 60_000)
    expect(fake.presence.setLocation).toHaveBeenLastCalledWith(
      expect.objectContaining({ activity: { action: 'water', until: 11_000 } }),
    )
    for (const duration of [0, -1, NaN, Infinity]) runtime.actions.activity('fish', duration)
    expect(fake.presence.setLocation).toHaveBeenCalledTimes(2)
    kernel.host.exitGame()
    fake.presence.setLocation.mockClear()
    runtime.actions.activity('harvest')
    expect(fake.presence.setLocation).not.toHaveBeenCalled()
    kernel.host.launchGame('qq-farm', 'team-farm')
    fake.presence.setLocation.mockClear()
    runtime.actions.activity('harvest')
    expect(fake.presence.setLocation).not.toHaveBeenCalled()
    const current = kernel.games.create(kernel.host.getState().activeGame!)!
    fake.signOut()
    fake.presence.setLocation.mockClear()
    current.actions.activity('harvest')
    expect(fake.presence.setLocation).not.toHaveBeenCalled()
    kernel.dispose()
  })

  test('a rejected activity presence write does not reject the game action', async () => {
    const { fake, kernel } = bootKernel()
    kernel.host.launchGame('qq-farm', 'team-farm')
    const runtime = kernel.games.create(kernel.host.getState().activeGame!)!
    const error = new Error('Disconnected')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      fake.presence.setLocation.mockRejectedValueOnce(error)
      runtime.actions.activity('fish')
      await Promise.resolve()
      expect(warn).toHaveBeenCalledWith('Game activity presence failed', error)
    } finally {
      warn.mockRestore()
      kernel.dispose()
    }
  })

  test('core entry counts survive leaving and sign-out, separate targets, and reset with the page core', () => {
    const { fake, kernel } = bootKernel()
    kernel.host.launchGame('qq-farm', 'team-farm', 'bob')
    const visitor = kernel.games.create(kernel.host.getState().activeGame!)!
    expect(visitor.entryCount.get()).toBe(1)
    kernel.host.launchGame('qq-farm', 'team-farm')
    const own = kernel.games.create(kernel.host.getState().activeGame!)!
    expect(own.entryCount.get()).toBe(1)
    kernel.games.create(kernel.host.getState().activeGame!)
    expect(own.entryCount.get()).toBe(1)
    const changed = vi.fn()
    const stop = own.entryCount.subscribe(changed)
    kernel.host.exitGame()
    expect(own.entryCount.get()).toBe(1)
    expect(changed).not.toHaveBeenCalled()
    kernel.host.launchGame('qq-farm', 'team-farm', 'alice')
    expect(own.entryCount.get()).toBe(2)
    expect(changed).toHaveBeenLastCalledWith(2)
    expect(visitor.entryCount.get()).toBe(1)
    kernel.host.launchGame('qq-farm', 'other-room')
    expect(kernel.games.create(kernel.host.getState().activeGame!)!.entryCount.get()).toBe(1)
    expect(own.entryCount.get()).toBe(2)
    stop()
    fake.signOut()
    fake.signIn()
    kernel.host.launchGame('qq-farm', 'team-farm')
    expect(own.entryCount.get()).toBe(3)
    expect(changed).toHaveBeenCalledTimes(1)
    expect(Object.keys(own.entryCount).sort()).toEqual(['get', 'subscribe'])
    kernel.dispose()

    const refreshed = bootKernel()
    refreshed.kernel.host.launchGame('qq-farm', 'team-farm')
    const fresh = refreshed.kernel.games.create(refreshed.kernel.host.getState().activeGame!)!
    expect(fresh.entryCount.get()).toBe(1)
    refreshed.kernel.dispose()
  })

  test('opens the partitioned room lazily only for games that declare sync.room', () => {
    const fake = createFakeSession('alice')
    const kernel = createKernel({ initialSkinId: 'default', session: fake.readable })
    const room = {
      schemaVersion: 1,
      board: z.object({ round: z.number() }),
      part: z.object({ coins: z.number() }),
      emptyBoard: () => ({ round: 0 }),
      maxParts: 8,
      partWriters: 'owner-only' as const,
    }
    const table: AnyGamePlugin = { ...farm, id: 'table', sync: { archetype: 'turn-based', room } }
    kernel.host.boot([farm, table])

    const plain = kernel.games.create({ gameId: 'qq-farm', roomId: 'team-farm' })!
    expect('room' in plain).toBe(false)
    const synced = kernel.games.create({ gameId: 'table', roomId: 'main' })!
    expect(fake.data.openPartitionedRoom).not.toHaveBeenCalled()
    expect(synced.room).toBe(synced.room)
    expect(fake.data.openPartitionedRoom).toHaveBeenCalledTimes(1)
    expect(fake.data.openPartitionedRoom).toHaveBeenCalledWith('table', 'main', room)
    expect(synced.me.uid).toBe('alice')
    kernel.dispose()
  })
})

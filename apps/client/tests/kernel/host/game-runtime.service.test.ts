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
})

import { describe, expect, test } from 'vitest'
import { setup } from '@tests/plugins/lobby/lobby.fixture.ts'
import { member } from '@tests/kernel/host/session.fixture.ts'
import { inArena, validArenaHp } from '@/shared/lobby/arena/arena.helper.ts'

const layout = {
  rows: Array.from({ length: 36 }, (_, row) =>
    row === 30 ? `${'.'.repeat(22)}S${'.'.repeat(25)}` : '.'.repeat(48),
  ),
  portals: {},
}

describe('lobby arena', () => {
  test('riding into the arena dismounts and leaving does not remount', () => {
    const entryLayout = { ...layout, rows: [...layout.rows] }
    entryLayout.rows[30] = '.'.repeat(48)
    entryLayout.rows[26] = `${'.'.repeat(23)}S${'.'.repeat(24)}`
    const { lobby, kernel, publishPosition } = setup(entryLayout)
    lobby.toggleMount()
    lobby.update(40, 'down')
    expect(lobby.get().motion?.mount).toBe('horse')
    lobby.update(20, 'down')
    expect(lobby.get().arena.active).toBe(true)
    expect(publishPosition.mock.lastCall?.[0]).not.toHaveProperty('mount')
    lobby.toggleMount()
    expect(lobby.get().motion?.mount).toBeUndefined()
    lobby.update(300, 'up')
    expect(lobby.get().arena.active).toBe(false)
    expect(lobby.get().motion?.mount).toBeUndefined()
    lobby.dispose()
    kernel.dispose()
  })

  test('clicking across the stage stays in move mode until the player chooses to aim', () => {
    const { lobby, kernel, throwProjectile } = setup(layout)
    lobby.update(16, null)
    expect(lobby.get().arena.active).toBe(true)
    lobby.click({ x: 27, y: 30 })
    lobby.update(900, null)
    expect(lobby.get().motion).toMatchObject({ px: 27, py: 30 })
    expect(throwProjectile).not.toHaveBeenCalled()
    lobby.selectProjectile('water')
    lobby.click({ x: 20, y: 30 })
    expect(throwProjectile).toHaveBeenCalledWith(expect.objectContaining({ k: 'water' }))
    lobby.update(500, 'right')
    expect(lobby.get().arena.active).toBe(false)
    expect(lobby.get().projectile).toBeNull()
    lobby.dispose()
    kernel.dispose()
  })

  test('bounds and HP choices are finite and explicit', () => {
    expect(inArena({ x: 16, y: 25 })).toBe(false)
    expect(inArena({ x: 23, y: 27 })).toBe(true)
    expect(inArena({ x: 23, y: 26 })).toBe(false)
    expect(inArena({ x: 31, y: 33 })).toBe(false)
    expect(inArena({ x: 25, y: 31 })).toBe(true)
    expect(inArena({ x: 26, y: 31 })).toBe(true)
    expect(inArena({ x: 29, y: 32 })).toBe(true)
    expect(inArena({ x: 30, y: 32 })).toBe(false)
    expect(inArena({ x: 18, y: 33 })).toBe(false)
    expect(inArena({ x: NaN, y: 30 })).toBe(false)
    expect(inArena({ x: 15, y: 25 })).toBe(false)
    expect(inArena({ x: 32, y: 26 })).toBe(false)
    expect(inArena({ x: 17, y: 34 })).toBe(false)
    for (const hp of [0, 9, 501, Infinity, NaN, 10.5]) expect(validArenaHp(hp)).toBe(false)
    expect(validArenaHp(250)).toBe(true)
  })

  test('only arena opponents damage HP; knockout blocks shots and respawns once', () => {
    const { lobby, kernel, fake, position, throwProjectile, publishPosition, setNow } =
      setup(layout)
    lobby.setMaxHp(20)
    fake.setMembers([{ id: 'bob', data: member('Bob') }])
    fake.setRoster({
      bob: {
        uid: 'bob',
        online: true,
        sessionCount: 1,
        location: { area: 'lobby' },
        lastSeen: 1000,
      },
    })
    position('bob', { x: 25, y: 30, f: 'left', m: false, t: 1000, arena: { hp: 100, maxHp: 100 } })
    lobby.update(16, null)
    expect(lobby.get().arena).toMatchObject({ active: true, hp: 20, maxHp: 20 })
    lobby.setMaxHp(500)
    expect(lobby.get().arena.maxHp).toBe(20)
    const shot = { ownerId: 'bob', kind: 'fire' as const, x: 25, y: 30, angleDeg: 180 }
    lobby.hit('alice', 'fire', { x: -1, y: 0 }, { ...shot, y: 8 })
    expect(lobby.get().arena.hp).toBe(20)
    lobby.hit('alice', 'fire', { x: -1, y: 0 }, shot)
    lobby.hit('alice', 'fire', { x: -1, y: 0 }, shot)
    expect(lobby.get().arena).toMatchObject({ hp: 0, respawnAt: 4000 })
    lobby.throwProjectile()
    expect(throwProjectile).not.toHaveBeenCalled()
    lobby.update(16, null)
    expect(publishPosition).toHaveBeenLastCalledWith(
      expect.objectContaining({ arena: { hp: 0, maxHp: 20 } }),
    )
    setNow(4000)
    lobby.update(16, null)
    expect(lobby.get().arena).toMatchObject({ hp: 20, respawnAt: 0 })
    lobby.throwProjectile()
    expect(throwProjectile).toHaveBeenCalledOnce()
    lobby.dispose()
    kernel.dispose()
  })

  test('farm presence stays visible at the garden and disappears after disconnect', () => {
    const { lobby, kernel, fake } = setup()
    fake.setMembers([{ id: 'bob', data: member('Bob') }])
    fake.setRoster({
      bob: {
        uid: 'bob',
        online: true,
        sessionCount: 1,
        location: { area: 'game', gameId: 'qq-farm', roomId: 'team-farm' },
        lastSeen: 1000,
      },
    })
    lobby.update(16, null)
    expect(lobby.get().entities.find((entity) => entity.id === 'bob')).toMatchObject({
      action: 'farm',
      bubble: '🌱 Farming',
    })
    fake.setRoster({})
    lobby.update(16, null)
    expect(lobby.get().entities.find((entity) => entity.id === 'bob')).toBeUndefined()
    lobby.dispose()
    kernel.dispose()
  })

  test('confirmed Farm activity changes the garden pose and bubble, then expires without writes', () => {
    const { lobby, kernel, fake, setNow, status, stopDetails } = setup()
    fake.setMembers([{ id: 'bob', data: member('Bob') }])
    const entry = {
      uid: 'bob',
      online: true,
      sessionCount: 1,
      lastSeen: 1000,
    }
    const location = { area: 'game', gameId: 'qq-farm', roomId: 'team-farm' } as const
    fake.setRoster({ bob: { ...entry, location } })
    lobby.entityInterest({ inView: new Set(['bob']), entered: ['bob'], left: [] })
    for (const [operation, action, description] of [
      ['plant', 'farm', 'planting crops'],
      ['water', 'farm', 'watering crops'],
      ['harvest', 'celebrate', 'collecting produce'],
      ['fish', 'interact', 'fishing'],
    ] as const) {
      status('bob', {
        ...entry,
        location: {
          ...location,
          activity: { action: operation, until: 9000 },
        },
      })
      lobby.update(16, null)
      expect(lobby.get().entities.find((entity) => entity.id === 'bob')).toMatchObject({
        action,
        gameActivity: { gameId: 'qq-farm', description },
      })
    }
    fake.presence.setLocation.mockClear()
    setNow(9000)
    lobby.update(16, null)
    expect(lobby.get().entities.find((entity) => entity.id === 'bob')).toMatchObject({
      action: 'farm',
      bubble: '🌱 Farming',
      gameActivity: { gameId: 'qq-farm', description: 'farming' },
    })
    expect(fake.presence.setLocation).not.toHaveBeenCalled()
    lobby.entityInterest({ inView: new Set(), entered: [], left: ['bob'] })
    expect(stopDetails).toHaveBeenCalledWith('bob')
    lobby.dispose()
    kernel.dispose()
  })
})

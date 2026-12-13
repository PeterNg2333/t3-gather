import { describe, expect, test, vi } from 'vitest'
import { setup } from '@tests/plugins/lobby/lobby.fixture.ts'
import { member } from '@tests/kernel/host/session.fixture.ts'
import { describeLobby } from '@/plugins/lobby/lobby.helper.ts'
import { arenaFrameLabel, REVIVE_MS } from '@/shared/lobby/arena/arena-life.helper.ts'
import type { ProjectileKind } from '@/kernel/sdk.ts'

const duel = () => {
  const context = setup({
    rows: Array.from({ length: 36 }, (_, row) =>
      row === 30 ? `${'.'.repeat(22)}S${'.'.repeat(25)}` : '.'.repeat(48),
    ),
    portals: {},
  })
  const { fake, lobby, position } = context
  const bob = (t: number, hp: number | null, x = 25) =>
    position('bob', {
      x,
      y: 30,
      f: 'left',
      m: false,
      t,
      ...(hp === null ? {} : { arena: { hp, maxHp: 20 } }),
    })
  const hit = (kind: ProjectileKind) =>
    lobby.hit('alice', kind, { x: -1, y: 0 }, { ownerId: 'bob', kind, x: 25, y: 30, angleDeg: 180 })
  const actor = (id: string) => lobby.get().entities.find((candidate) => candidate.id === id)
  lobby.setMaxHp(10)
  fake.setMembers([{ id: 'bob', data: member('Bob') }])
  fake.setRoster({
    bob: { uid: 'bob', online: true, sessionCount: 1, location: { area: 'lobby' }, lastSeen: 1000 },
  })
  bob(1000, 20)
  lobby.update(16, null)
  return { ...context, bob, hit, actor }
}

describe('Office Arena knockout', () => {
  test.each(['fire', 'water', 'snow'] as const)(
    'a fatal %s hit halts movement and counts down once',
    (kind) => {
      const { lobby, hit, actor, kernel, setNow, publishPosition, throwProjectile } = duel()
      const castMine = vi.fn(() => 'cast' as const)
      lobby.useSkills({ castMine })
      lobby.selectProjectile(null)
      lobby.click({ x: 25, y: 30 })
      lobby.update(40, null)
      expect(lobby.get().motion?.moving).toBe(true)
      hit(kind)
      const fallen = lobby.get().motion
      expect(fallen).toMatchObject({ moving: false, frame: 0 })
      expect(lobby.get()).toMatchObject({ routeTarget: null, frozen: false, wet: false })
      expect(describeLobby(lobby.get())).toBe('Knocked out · Respawn in 3s')
      for (const [elapsed, seconds] of [
        [0, 3],
        [999, 3],
        [1000, 2],
        [1999, 2],
        [2000, 1],
        [2999, 1],
      ]) {
        setNow(1000 + elapsed)
        lobby.click({ x: 19, y: 30 })
        lobby.selectProjectile('fire')
        lobby.throwProjectile()
        lobby.castSkill()
        hit('snow')
        lobby.update(100, 'left')
        expect(lobby.get().motion).toEqual(fallen)
        expect(lobby.get().routeTarget).toBeNull()
        expect(lobby.get().hitCount).toBe(1)
        expect(lobby.get().arena).toMatchObject({ hp: 0, respawnAt: 4000 })
        expect(lobby.get().frozen).toBe(false)
        expect(actor('alice')?.arenaFrame).toMatchObject({ phase: 'down', seconds })
        expect(describeLobby(lobby.get())).toBe(`Knocked out · Respawn in ${seconds}s`)
        expect(publishPosition.mock.lastCall?.[0].arena).toEqual({ hp: 0, maxHp: 10 })
      }
      expect(throwProjectile).not.toHaveBeenCalled()
      expect(castMine).not.toHaveBeenCalled()
      setNow(4000)
      lobby.update(16, null)
      expect(lobby.get().arena.hp).toBe(10)
      expect(actor('alice')?.arenaFrame).toMatchObject({ phase: 'revive', elapsedMs: 0 })
      expect(lobby.get().motion).toEqual(fallen)
      lobby.update(150, null)
      expect(lobby.get().motion).toEqual(fallen)
      expect(lobby.inputBlocked).toBe(false)
      lobby.update(150, 'right')
      expect(lobby.get().motion?.px).toBe(fallen!.px + 1)
      setNow(4000 + REVIVE_MS)
      lobby.update(16, null)
      expect(actor('alice')?.arenaFrame).toBeUndefined()
      lobby.dispose()
      kernel.dispose()
    },
  )

  test('remote countdown uses the first zero sample and waits for actual recovery', () => {
    const { lobby, kernel, actor, bob, setNow } = duel()
    const remote = () => actor('bob')?.arenaFrame
    setNow(2400)
    bob(1200, 0, 24)
    lobby.update(16, null)
    expect(remote()).toMatchObject({ phase: 'down', seconds: 2 })
    expect(actor('bob')?.motion).toMatchObject({ px: 24, moving: false })
    setNow(3350)
    bob(3300, 0, 25)
    bob(1100, 20)
    lobby.update(16, null)
    expect(arenaFrameLabel(remote()!)).toBe('KO · 1s')
    expect(actor('bob')?.motion.px).toBe(24)
    setNow(4400)
    lobby.update(16, null)
    expect(arenaFrameLabel(remote()!)).toBe('KO')
    bob(4300, 20)
    lobby.update(16, null)
    expect(arenaFrameLabel(remote()!)).toBe('Revived')
    expect(remote()?.elapsedMs).toBe(100)
    setNow(4500)
    bob(4500, 20)
    lobby.update(16, null)
    expect(remote()?.elapsedMs).toBe(200)
    setNow(5300)
    lobby.update(16, null)
    expect(remote()).toBeUndefined()
    lobby.dispose()
    kernel.dispose()
  })

  test('exit, disconnect and re-entry cannot replay a revival or keep a stale timer', () => {
    const { lobby, kernel, actor, position, bob, setNow } = duel()
    lobby.useReducedFx(() => true)
    setNow(1500)
    bob(1200, 0)
    lobby.update(16, null)
    expect(actor('bob')?.arenaFrame).toMatchObject({ phase: 'down', reduced: true })
    bob(1300, null)
    lobby.update(16, null)
    expect(actor('bob')?.arenaFrame).toBeUndefined()
    bob(1400, 20)
    lobby.update(16, null)
    expect(actor('bob')?.arenaFrame).toBeUndefined()
    bob(1500, 0)
    position('bob', null)
    lobby.update(16, null)
    expect(actor('bob')).toBeUndefined()
    setNow(1800)
    bob(1800, 20)
    lobby.update(16, null)
    expect(actor('bob')?.arenaFrame).toBeUndefined()
    lobby.dispose()
    kernel.dispose()
  })
})

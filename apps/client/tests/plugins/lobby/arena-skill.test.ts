import { describe, expect, test } from 'vitest'
import { setup } from './lobby.fixture.ts'
import { member } from '@tests/kernel/host/session.fixture.ts'
import type { SkillSpec } from '@/shared/lobby/fx.types.ts'
import { skillOf } from '../../shared/lobby/skill.fixture.ts'

const layout = {
  rows: Array.from({ length: 24 }, (_, row) =>
    row === 18 ? '............S...................' : '.'.repeat(32),
  ),
  portals: {},
}
const ORIGIN = { x: 15, y: 18 }
const LEFT = 180

const arenaSetup = (bobInArena = true) => {
  const context = setup(layout)
  const { lobby, fake, position } = context
  fake.setMembers([{ id: 'bob', data: member('Bob') }])
  fake.setRoster({
    bob: { uid: 'bob', online: true, sessionCount: 1, location: { area: 'lobby' }, lastSeen: 1000 },
  })
  position('bob', {
    x: 15,
    y: 18,
    f: 'left',
    m: false,
    t: 1000,
    ...(bobInArena ? { arena: { hp: 100, maxHp: 100 } } : {}),
  })
  lobby.update(16, null)
  return context
}
const skill = (changes: Partial<SkillSpec> = {}) => skillOf({ damage: 12, hits: 1, ...changes })

describe('arena skills (victim side)', () => {
  test('a line skill from an arena opponent removes its damage', () => {
    const { lobby } = arenaSetup()
    lobby.skillTick('bob', skill(), ORIGIN, LEFT)
    expect(lobby.get().arena.hp).toBe(100 - 12)
  })

  test('hits outside the shape, behind the caster or beyond the range do nothing', () => {
    const { lobby } = arenaSetup()
    lobby.skillTick('bob', skill(), ORIGIN, 0)
    lobby.skillTick('bob', skill({ rangeTiles: 1 }), ORIGIN, LEFT)
    lobby.skillTick('bob', skill({ shape: 'line' }), { x: 15, y: 20 }, LEFT)
    expect(lobby.get().arena.hp).toBe(100)
  })

  test('the attacker must be in the arena with HP, and the skill must start in the arena', () => {
    const outside = arenaSetup(false)
    outside.lobby.skillTick('bob', skill(), ORIGIN, LEFT)
    expect(outside.lobby.get().arena.hp).toBe(100)
    const { lobby } = arenaSetup()
    lobby.skillTick('bob', skill(), { x: 15, y: 8 }, LEFT)
    lobby.skillTick('mallory', skill(), ORIGIN, LEFT)
    lobby.skillTick('alice', skill(), ORIGIN, LEFT)
    expect(lobby.get().arena.hp).toBe(100)
  })

  test('a player outside the arena takes no damage', () => {
    const { lobby, fake, position } = setup({
      rows: Array.from({ length: 24 }, (_, row) =>
        row === 12 ? '............S...................' : '.'.repeat(32),
      ),
      portals: {},
    })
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
    position('bob', { x: 15, y: 18, f: 'left', m: false, t: 1000, arena: { hp: 100, maxHp: 100 } })
    lobby.update(16, null)
    expect(lobby.get().arena.active).toBe(false)
    lobby.skillTick('bob', skill({ shape: 'circle', radiusTiles: 3, rangeTiles: 8 }), ORIGIN, LEFT)
    expect(lobby.get().arena.hp).toBe(100)
  })

  test('only attack and debuff skills hurt others', () => {
    const { lobby } = arenaSetup()
    lobby.skillTick('bob', skill({ skillKind: 'buff', shape: 'self', damage: 0 }), ORIGIN, LEFT)
    lobby.skillTick('bob', skill({ skillKind: 'defence', shape: 'self', damage: 0 }), ORIGIN, LEFT)
    expect(lobby.get().arena.hp).toBe(100)
  })

  test('HP never goes below zero, a knockout starts the respawn, and statuses are cleared', () => {
    const { lobby } = arenaSetup()
    lobby.applySelfStatus(
      skill({
        skillKind: 'defence',
        shape: 'self',
        damage: 0,
        status: { type: 'guard', magnitude: 10, durationMs: 6000 },
      }),
    )
    for (let hit = 0; hit < 12; hit += 1)
      lobby.skillTick('bob', skill({ damage: 30 }), ORIGIN, LEFT)
    expect(lobby.get().arena).toMatchObject({ hp: 0, respawnAt: 4000 })
    lobby.update(16, null)
    expect(lobby.get().effects).toEqual([])
    lobby.skillTick('bob', skill(), ORIGIN, LEFT)
    expect(lobby.get().arena.hp).toBe(0)
  })

  test('a shield and a guard reduce the damage a skill deals', () => {
    const { lobby } = arenaSetup()
    lobby.applySelfStatus(
      skill({
        skillKind: 'defence',
        shape: 'self',
        damage: 0,
        status: { type: 'shield', magnitude: 5, durationMs: 4000 },
      }),
    )
    lobby.update(16, null)
    expect(lobby.get().effects).toEqual(['Shield 5'])
    lobby.skillTick('bob', skill({ damage: 12 }), ORIGIN, LEFT)
    expect(lobby.get().arena.hp).toBe(100 - 7)
    lobby.update(16, null)
    expect(lobby.get().effects).toEqual([])
  })

  test('slow and silence from a debuff apply after a hit, and silence blocks casting', () => {
    const { lobby, kernel } = arenaSetup()
    lobby.skillTick(
      'bob',
      skill({
        skillKind: 'debuff',
        status: { type: 'silence', magnitude: 0, durationMs: 1500 },
      }),
      ORIGIN,
      LEFT,
    )
    lobby.skillTick(
      'bob',
      skill({
        skillKind: 'debuff',
        status: { type: 'slow', magnitude: 40, durationMs: 2000 },
      }),
      ORIGIN,
      LEFT,
    )
    lobby.update(16, null)
    expect(lobby.get().effects).toEqual(['Slow -40%', 'Silenced'])
    expect(lobby.isSilenced()).toBe(true)
    lobby.dispose()
    kernel.dispose()
  })

  test('freeze stops movement like a snowball', () => {
    const { lobby } = arenaSetup()
    lobby.skillTick(
      'bob',
      skill({
        skillKind: 'debuff',
        status: { type: 'freeze', magnitude: 0, durationMs: 1500 },
      }),
      ORIGIN,
      LEFT,
    )
    lobby.update(16, null)
    expect(lobby.get().frozen).toBe(true)
  })

  test('a knockback skill pushes the target away from the caster', () => {
    const { lobby } = arenaSetup()
    const before = lobby.get().motion!.px
    lobby.skillTick(
      'bob',
      skill({ status: { type: 'knockback', magnitude: 2, durationMs: 0 } }),
      ORIGIN,
      LEFT,
    )
    for (let frame = 0; frame < 30; frame += 1) lobby.update(16, null)
    expect(lobby.get().motion!.px).toBeLessThan(before)
  })

  test('a hit shows its damage above the victim and a shield shows Blocked', () => {
    const { lobby, renderer } = arenaSetup()
    lobby.skillTick('bob', skill({ damageText: 'crit' }), ORIGIN, LEFT)
    expect(renderer.damage).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({ text: '12!' }),
      false,
    )
    lobby.skillTick('bob', skill({ damageText: 'none' }), ORIGIN, LEFT)
    expect(renderer.damage).toHaveBeenCalledTimes(1)
    lobby.applySelfStatus(
      skill({
        skillKind: 'defence',
        shape: 'self',
        damage: 0,
        status: { type: 'shield', magnitude: 40, durationMs: 4000 },
      }),
    )
    lobby.skillTick('bob', skill(), ORIGIN, LEFT)
    expect(renderer.damage).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({ text: 'Blocked' }),
      false,
    )
  })

  test('status badges follow the statuses on the player and clear when they end', () => {
    const { lobby, renderer } = arenaSetup()
    lobby.applySelfStatus(
      skill({
        skillKind: 'buff',
        shape: 'self',
        damage: 0,
        statusIcon: 'hearts',
        status: { type: 'haste', magnitude: 20, durationMs: 1000 },
      }),
    )
    lobby.update(16, null)
    const shown = renderer.badges.mock.calls.at(-1)!
    expect(shown[1]).toEqual([
      expect.objectContaining({ type: 'haste', polarity: 'buff', icon: 'hearts' }),
    ])
    lobby.update(16, null)
    expect(renderer.badges).toHaveBeenCalledTimes(1)
  })
})

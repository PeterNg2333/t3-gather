import { describe, expect, test } from 'vitest'
import { setup } from '@tests/plugins/lobby/lobby.fixture.ts'
import { member } from '@tests/kernel/host/session.fixture.ts'
import { ARENA } from '@/shared/lobby/arena/arena.helper.ts'
import type { SkillSpec } from '@/shared/lobby/skill/skill.types.ts'
import { skillOf } from '@tests/shared/lobby/skill/skill.fixture.ts'

const VICTIM = { x: ARENA.x + 4, y: ARENA.y + 5 }
const layout = {
  rows: Array.from({ length: 36 }, (_, row) =>
    row === VICTIM.y ? `${'.'.repeat(VICTIM.x)}S${'.'.repeat(47 - VICTIM.x)}` : '.'.repeat(48),
  ),
  portals: {},
}
const ORIGIN = { x: VICTIM.x + 3, y: VICTIM.y }
const LEFT = 180

const arenaSetup = (bobInArena = true, maxHp?: number) => {
  const context = setup(layout)
  const { lobby, fake, position } = context
  if (maxHp !== undefined) lobby.setMaxHp(maxHp)
  fake.setMembers([{ id: 'bob', data: member('Bob') }])
  fake.setRoster({
    bob: { uid: 'bob', online: true, sessionCount: 1, location: { area: 'lobby' }, lastSeen: 1000 },
  })
  position('bob', {
    x: ORIGIN.x,
    y: ORIGIN.y,
    f: 'left',
    m: false,
    t: 1000,
    ...(bobInArena ? { arena: { hp: 100, maxHp: 100 } } : {}),
  })
  lobby.update(16, null)
  return context
}
const skill = (changes: Partial<SkillSpec> = {}) => skillOf({ damage: 12, hits: 1, ...changes })
const hit = (
  lobby: ReturnType<typeof setup>['lobby'],
  uid: string,
  spec: SkillSpec,
  origin = ORIGIN,
  angle = LEFT,
  withStatus = true,
) => lobby.skillTick(uid, spec, { ...origin, a: angle }, withStatus)
const debuff = (status: SkillSpec['status'], changes: Partial<SkillSpec> = {}) =>
  skill({ skillKind: 'debuff', status, ...changes })

describe('arena skills (victim side)', () => {
  test('a line skill from an arena opponent removes its damage', () => {
    const { lobby } = arenaSetup()
    hit(lobby, 'bob', skill(), ORIGIN, LEFT)
    expect(lobby.get().arena.hp).toBe(100 - 12)
  })

  test('hits outside the shape, behind the caster or beyond the range do nothing', () => {
    const { lobby } = arenaSetup()
    hit(lobby, 'bob', skill(), ORIGIN, 0)
    hit(lobby, 'bob', skill({ rangeTiles: 1 }), ORIGIN, LEFT)
    hit(lobby, 'bob', skill({ shape: 'line' }), { x: ORIGIN.x, y: ORIGIN.y + 2 }, LEFT)
    expect(lobby.get().arena.hp).toBe(100)
  })

  test('the attacker must be in the arena with HP, and the skill must start in the arena', () => {
    const outside = arenaSetup(false)
    hit(outside.lobby, 'bob', skill(), ORIGIN, LEFT)
    expect(outside.lobby.get().arena.hp).toBe(100)
    const { lobby } = arenaSetup()
    hit(lobby, 'bob', skill(), { x: 15, y: 8 }, LEFT)
    hit(lobby, 'mallory', skill(), ORIGIN, LEFT)
    hit(lobby, 'alice', skill(), ORIGIN, LEFT)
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
    position('bob', {
      x: ORIGIN.x,
      y: ORIGIN.y,
      f: 'left',
      m: false,
      t: 1000,
      arena: { hp: 100, maxHp: 100 },
    })
    lobby.update(16, null)
    expect(lobby.get().arena.active).toBe(false)
    hit(lobby, 'bob', skill({ shape: 'circle', radiusTiles: 3, rangeTiles: 8 }), ORIGIN, LEFT)
    expect(lobby.get().arena.hp).toBe(100)
  })

  test('only attack and debuff skills hurt others', () => {
    const { lobby } = arenaSetup()
    hit(lobby, 'bob', skill({ skillKind: 'buff', shape: 'self', damage: 0 }), ORIGIN, LEFT)
    hit(lobby, 'bob', skill({ skillKind: 'defence', shape: 'self', damage: 0 }), ORIGIN, LEFT)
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
    for (let blow = 0; blow < 12; blow += 1) hit(lobby, 'bob', skill({ damage: 30 }), ORIGIN, LEFT)
    expect(lobby.get().arena).toMatchObject({ hp: 0, respawnAt: 4000 })
    lobby.update(16, null)
    expect(lobby.get().effects).toEqual([])
    hit(lobby, 'bob', skill(), ORIGIN, LEFT)
    expect(lobby.get().arena.hp).toBe(0)
  })

  test('every attack cast deals the same 15 damage, even when its saved numbers claim more', () => {
    const { lobby } = arenaSetup()
    const cast = { ...ORIGIN, a: LEFT }
    const edited = skill({ damage: 30, hits: 2 })
    for (let tick = 0; tick < 2; tick += 1) lobby.skillTick('bob', edited, cast, true)
    expect(lobby.get().arena.hp).toBe(100 - 15)
    lobby.skillTick('bob', edited, { ...cast }, true)
    expect(lobby.get().arena.hp).toBe(100 - 30)
  })

  test('a debuff cast deals the smaller standard 5 damage', () => {
    const { lobby } = arenaSetup()
    const cast = { ...ORIGIN, a: LEFT }
    const slow = debuff({ type: 'slow', magnitude: 10, durationMs: 1000 }, { damage: 30, hits: 3 })
    for (let tick = 0; tick < 3; tick += 1) lobby.skillTick('bob', slow, cast, tick === 0)
    expect(lobby.get().arena.hp).toBe(100 - 5)
  })

  test('haste makes the caster take more damage while it lasts', () => {
    const { lobby } = arenaSetup()
    lobby.applySelfStatus(
      skill({
        skillKind: 'buff',
        shape: 'self',
        damage: 0,
        status: { type: 'haste', magnitude: 20, durationMs: 4000 },
      }),
    )
    hit(lobby, 'bob', skill({ damage: 10, hits: 1 }), ORIGIN, LEFT)
    expect(lobby.get().arena.hp).toBe(100 - 12)
    lobby.update(16, null)
    expect(lobby.get().effects).toEqual(['Haste +20%', 'Exposed +20%'])
  })

  test('a full-health player with the lowest HP survives the strongest single cast', () => {
    const { lobby } = arenaSetup(true, 10)
    const cast = { ...ORIGIN, a: LEFT }
    for (let tick = 0; tick < 2; tick += 1)
      lobby.skillTick('bob', skill({ damage: 30, hits: 2 }), cast, true)
    expect(lobby.get().arena).toMatchObject({ hp: 6, maxHp: 10 })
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
    expect(lobby.get().effects).toEqual(['Shield 5', 'Heavy -4%'])
    hit(lobby, 'bob', skill({ damage: 12 }), ORIGIN, LEFT)
    expect(lobby.get().arena.hp).toBe(100 - 7)
    lobby.update(16, null)
    expect(lobby.get().effects).toEqual([])
  })

  test('slow and silence from a debuff apply after a hit, and silence blocks casting', () => {
    const { lobby, kernel } = arenaSetup()
    hit(
      lobby,
      'bob',
      skill({
        skillKind: 'debuff',
        status: { type: 'silence', magnitude: 0, durationMs: 1500 },
      }),
      ORIGIN,
      LEFT,
    )
    hit(
      lobby,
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
    hit(
      lobby,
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
    hit(
      lobby,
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
    hit(lobby, 'bob', skill({ damageText: 'crit' }), ORIGIN, LEFT)
    expect(renderer.damage).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({ text: '12!' }),
      false,
    )
    hit(lobby, 'bob', skill({ damageText: 'none' }), ORIGIN, LEFT)
    expect(renderer.damage).toHaveBeenCalledTimes(1)
    lobby.applySelfStatus(
      skill({
        skillKind: 'defence',
        shape: 'self',
        damage: 0,
        status: { type: 'shield', magnitude: 40, durationMs: 4000 },
      }),
    )
    hit(lobby, 'bob', skill(), ORIGIN, LEFT)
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

  test('a status lands only when the hit carries it, so multi-hit skills apply it once', () => {
    const { lobby } = arenaSetup()
    const slow = debuff({ type: 'slow', magnitude: 40, durationMs: 2000 })
    expect(hit(lobby, 'bob', slow, ORIGIN, LEFT, false)).toBe(true)
    lobby.update(16, null)
    expect(lobby.get().effects).toEqual([])
    expect(hit(lobby, 'bob', slow, ORIGIN, 0, true)).toBe(false)
    lobby.update(16, null)
    expect(lobby.get().effects).toEqual([])
  })

  test('a freeze with ignore stacking does not extend an active freeze', () => {
    const { lobby, setNow } = arenaSetup()
    hit(lobby, 'bob', debuff({ type: 'freeze', magnitude: 0, durationMs: 1000 }))
    setNow(1600)
    hit(
      lobby,
      'bob',
      debuff({ type: 'freeze', magnitude: 0, durationMs: 1500 }, { stacking: 'ignore' }),
    )
    setNow(2100)
    lobby.update(16, null)
    expect(lobby.get().frozen).toBe(false)
  })

  test('a knockout clears a freeze and its badge', () => {
    const { lobby, renderer, setNow } = arenaSetup()
    hit(lobby, 'bob', debuff({ type: 'freeze', magnitude: 0, durationMs: 1500 }))
    lobby.update(16, null)
    expect(renderer.badges.mock.calls.at(-1)![1]).toEqual([
      expect.objectContaining({ type: 'freeze' }),
    ])
    for (let blow = 0; blow < 10; blow += 1) hit(lobby, 'bob', skill({ damage: 30 }))
    const down = lobby.get().motion
    lobby.update(150, 'right')
    expect(lobby.get().motion).toEqual(down)
    expect(lobby.get().entities.find((entity) => entity.isSelf)?.arenaFrame).toMatchObject({
      phase: 'down',
      seconds: 3,
    })
    expect(lobby.get().frozen).toBe(false)
    expect(renderer.badges.mock.calls.at(-1)![1]).toEqual([])
    setNow(4000)
    lobby.update(16, null)
    expect(lobby.get().entities.find((entity) => entity.isSelf)?.arenaFrame?.phase).toBe('revive')
  })

  test('knockback pushes as many tiles as its magnitude', () => {
    const { lobby } = arenaSetup()
    const before = lobby.get().motion!.px
    hit(lobby, 'bob', skill({ status: { type: 'knockback', magnitude: 3, durationMs: 0 } }))
    for (let frame = 0; frame < 80; frame += 1) lobby.update(16, null)
    expect(before - lobby.get().motion!.px).toBe(3)
  })

  test('defence and buff skills outside the arena do not apply combat statuses', () => {
    const { lobby } = setup({
      rows: Array.from({ length: 24 }, (_, row) =>
        row === 10 ? '............S...................' : '.'.repeat(32),
      ),
      portals: {},
    })
    lobby.update(16, null)
    expect(lobby.get().arena.active).toBe(false)
    lobby.applySelfStatus(
      skill({
        skillKind: 'defence',
        shape: 'self',
        damage: 0,
        status: { type: 'shield', magnitude: 30, durationMs: 4000 },
      }),
    )
    lobby.update(16, null)
    expect(lobby.get().effects).toEqual([])
  })
})

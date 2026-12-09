import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { skillOf } from '@tests/shared/lobby/skill/skill.fixture.ts'
import { doc, NOW, setupSkills } from './skill-service.fixture.ts'

beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: false })))
afterEach(() => vi.unstubAllGlobals())

describe('SkillService', () => {
  test('knows the cooldown from the saved time and the server clock', () => {
    const { service } = setupSkills({ ...doc(), generatedAt: NOW - 100_000 })
    expect(service.readyInMs()).toBe(500_000)
    expect(setupSkills(doc()).service.readyInMs()).toBe(480_000)
    expect(setupSkills(null).service.readyInMs()).toBe(0)
    expect(setupSkills({ ...doc(), generatedAt: NOW - 700_000 }).service.readyInMs()).toBe(0)
  })

  test('save writes the next revision with the server time', async () => {
    const first = setupSkills(null)
    await first.service.save(skillOf())
    expect(first.written[0]).toMatchObject({
      ref: { collection: 'skills', id: 'alice' },
      value: { revision: 1, spec: { name: 'Ember Lance', phases: expect.any(String) } },
    })
    const second = setupSkills(doc(4))
    await second.service.save(skillOf())
    expect(second.written[0]).toMatchObject({ value: { revision: 5 } })
  })

  test('casting sends the revision and cooldown and plays the aimed skill for the caster', () => {
    const { service, castSkill, viewer } = setupSkills(doc(3))
    expect(service.castMine(90)).toBe('cast')
    expect(castSkill).toHaveBeenCalledWith(
      expect.objectContaining({
        x: 3,
        y: 4,
        a: 90,
        s: 3,
        cooldownMs: 6000,
        effect: expect.objectContaining({ damage: expect.any(Number) }),
        visual: expect.objectContaining({ phases: expect.any(Object) }),
      }),
    )
    expect(viewer.playSkill).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'skill', name: 'Ember Lance' }),
      { x: 3, y: 4, a: 90 },
      { reduced: false, skipMs: 0 },
    )
  })

  test('casting without a skill or inside the cooldown does nothing', () => {
    expect(setupSkills(null).service.castMine(0)).toBe('none')
    const { service, castSkill } = setupSkills(doc())
    expect(service.castMine(0)).toBe('cast')
    expect(service.castMine(0)).toBe('cooldown')
    expect(castSkill).toHaveBeenCalledTimes(1)
  })

  test('the cast countdown starts at the skill cooldown and runs down to zero', () => {
    const clock = { now: 1_700_000_000_000 }
    const { service } = setupSkills(doc(), {}, clock)
    expect(service.castReadyInMs()).toBe(0)
    expect(service.castMine(0)).toBe('cast')
    expect(service.castReadyInMs()).toBe(6000)
    clock.now += 5000
    expect(service.castReadyInMs()).toBe(1000)
    clock.now += 2000
    expect(service.castReadyInMs()).toBe(0)
    expect(setupSkills(null).service.castReadyInMs()).toBe(0)
  })

  test('a closed gate (hidden tab or in a game) does not play anything', () => {
    const { service, castSkill, viewer } = setupSkills(doc())
    castSkill.mockReturnValueOnce(false)
    expect(service.castMine(0)).toBe('closed')
    expect(viewer.playSkill).not.toHaveBeenCalled()
  })

  test('casting a defence or buff skill applies it to the caster', () => {
    const { service, arena } = setupSkills(
      doc(1, {
        skillKind: 'buff',
        shape: 'self',
        rangeTiles: 0,
        damage: 0,
        status: { type: 'haste', magnitude: 20, durationMs: 3000 },
      }),
    )
    expect(service.castMine(0)).toBe('cast')
    expect(arena.applySelfStatus).toHaveBeenCalledWith(
      expect.objectContaining({ skillKind: 'buff' }),
    )
  })

  test('signing out forgets the saved skill', () => {
    const { service, signOut } = setupSkills(doc(2))
    expect(service.mine()?.revision).toBe(2)
    signOut()
    expect(service.mine()).toBeNull()
    expect(service.castMine(0)).toBe('none')
  })
})

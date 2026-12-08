import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { SessionPort } from '@/kernel/sdk.ts'
import { FxPrefs } from '@/plugins/lobby/fx-prefs.service.ts'
import { SkillService } from '@/plugins/lobby/skill.service.ts'
import type { SkillDoc } from '@/shared/lobby/fx.types.ts'
import { skillOf } from '../../shared/lobby/skill.fixture.ts'

const NOW = 1_700_000_000_000

type Receive = (doc: SkillDoc | null) => void
type Cast = { x: number; y: number; a: number; t: number; n: number; s: number; k: 'skill' }

const setup = (
  own: SkillDoc | null = null,
  others: Record<string, SkillDoc | null> = {},
  clock = { now: NOW },
) => {
  const arena = { skillTick: vi.fn(), applySelfStatus: vi.fn() }
  const ownWatchers: Receive[] = []
  const fetches: string[] = []
  const written: unknown[] = []
  let castHandler: (uid: string, cast: Cast) => void = () => {}
  const castSkill = vi.fn(() => true)
  const data = {
    set: vi.fn(async (ref: unknown, value: unknown) => void written.push({ ref, value })),
    watchDoc: (ref: { id: string }, receive: Receive) => {
      if (ref.id === 'alice') {
        ownWatchers.push(receive)
        receive(own)
      } else {
        fetches.push(ref.id)
        queueMicrotask(() => receive(others[ref.id] ?? null))
      }
      return () => {}
    },
  }
  const presence = {
    now: () => clock.now,
    castSkill,
    watchSkillCasts: (handler: typeof castHandler) => {
      castHandler = handler
      return () => {}
    },
  }
  const session = { me: { uid: 'alice' }, data, presence } as unknown as SessionPort
  const viewer = {
    selfPosition: () => ({ x: 3, y: 4 }),
    playEffectAt: vi.fn(() => true),
  }
  const prefs = new FxPrefs()
  const service = new SkillService(
    { session: { get: () => session, subscribe: () => () => {} } },
    viewer,
    prefs,
    arena,
  )
  return {
    arena,
    clock,
    service,
    viewer,
    prefs,
    castSkill,
    written,
    fetches,
    data,
    ownWatchers,
    cast: (uid: string, cast: Cast) => castHandler(uid, cast),
  }
}

const doc = (revision = 1, overrides = {}): SkillDoc => ({
  revision,
  generatedAt: NOW - 120_000,
  spec: skillOf(overrides),
})
const shot = (n: number, s = 1, t = NOW - 500): Cast => ({ k: 'skill', x: 7, y: 8, a: 90, t, n, s })

beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: false })))
afterEach(() => vi.unstubAllGlobals())

describe('SkillService', () => {
  test('knows the cooldown from the saved time and the server clock', () => {
    const { service } = setup({ ...doc(), generatedAt: NOW - 100_000 })
    expect(service.readyInMs()).toBe(500_000)
    expect(setup(doc()).service.readyInMs()).toBe(480_000)
    expect(setup(null).service.readyInMs()).toBe(0)
    expect(setup({ ...doc(), generatedAt: NOW - 700_000 }).service.readyInMs()).toBe(0)
  })

  test('save writes the next revision with the server time', async () => {
    const first = setup(null)
    await first.service.save(skillOf())
    expect(first.written[0]).toMatchObject({
      ref: { collection: 'skills', id: 'alice' },
      value: { revision: 1, spec: { name: 'Ember Lance' } },
    })
    const second = setup(doc(4))
    await second.service.save(skillOf())
    expect(second.written[0]).toMatchObject({ value: { revision: 5 } })
  })

  test('casting sends the revision and cooldown and plays the skill for the caster', () => {
    const { service, castSkill, viewer } = setup(doc(3))
    expect(service.castMine(90)).toBe('cast')
    expect(castSkill).toHaveBeenCalledWith({ x: 3, y: 4, a: 90, s: 3, cooldownMs: 6000 })
    expect(viewer.playEffectAt).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'effect', name: 'Ember Lance' }),
      { x: 3, y: 4 },
      { reduced: false, skipMs: 0 },
    )
  })

  test('casting without a skill or inside the cooldown does nothing', () => {
    expect(setup(null).service.castMine(0)).toBe('none')
    const { service, castSkill } = setup(doc())
    expect(service.castMine(0)).toBe('cast')
    expect(service.castMine(0)).toBe('cooldown')
    expect(castSkill).toHaveBeenCalledTimes(1)
  })

  test('a closed gate (hidden tab or in a game) does not play anything', () => {
    const { service, castSkill, viewer } = setup(doc())
    castSkill.mockReturnValueOnce(false)
    expect(service.castMine(0)).toBe('closed')
    expect(viewer.playEffectAt).not.toHaveBeenCalled()
  })

  test('a teammate cast fetches their doc once per revision and plays it at their position', async () => {
    const { cast, viewer, fetches } = setup(null, { bob: doc(2) })
    cast('bob', shot(1, 2))
    await vi.waitFor(() => expect(viewer.playEffectAt).toHaveBeenCalledTimes(1))
    expect(viewer.playEffectAt).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Ember Lance' }),
      { x: 7, y: 8 },
      { reduced: false, skipMs: 500 },
    )
    cast('bob', shot(2, 2, NOW - 10))
    await vi.waitFor(() => expect(viewer.playEffectAt).toHaveBeenCalledTimes(1))
    expect(fetches).toEqual(['bob'])
  })

  test('a cast for a revision that does not match the saved doc is ignored', async () => {
    const { cast, viewer } = setup(null, { bob: doc(5) })
    cast('bob', shot(1, 4))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(viewer.playEffectAt).not.toHaveBeenCalled()
  })

  test('a cast without a saved doc is ignored', async () => {
    const { cast, viewer } = setup(null, {})
    vi.useFakeTimers()
    cast('eve', shot(1))
    await vi.advanceTimersByTimeAsync(5000)
    vi.useRealTimers()
    expect(viewer.playEffectAt).not.toHaveBeenCalled()
  })

  test('casts that come faster than the skill cooldown are ignored', async () => {
    const { cast, viewer } = setup(null, { bob: doc(1) })
    cast('bob', shot(1, 1, NOW - 1000))
    await vi.waitFor(() => expect(viewer.playEffectAt).toHaveBeenCalledTimes(1))
    cast('bob', shot(2, 1, NOW - 500))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(viewer.playEffectAt).toHaveBeenCalledTimes(1)
  })

  test('muted viewers do not see teammate skills and the same cast is not played twice', async () => {
    const { cast, viewer, prefs } = setup(null, { bob: doc(1), carol: doc(1) })
    prefs.set({ muted: true })
    cast('bob', shot(1))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(viewer.playEffectAt).not.toHaveBeenCalled()
    prefs.set({ muted: false })
    cast('carol', shot(1))
    cast('carol', shot(1))
    await vi.waitFor(() => expect(viewer.playEffectAt).toHaveBeenCalledTimes(1))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(viewer.playEffectAt).toHaveBeenCalledTimes(1)
  })

  test('a saved doc that breaks the rules is cleaned before it is played', async () => {
    const hostile = doc(1, { damage: 30, hits: 5, cooldownMs: 4000 })
    const { cast, viewer } = setup(null, { bob: hostile })
    cast('bob', shot(1))
    await vi.waitFor(() => expect(viewer.playEffectAt).toHaveBeenCalledTimes(1))
  })
})

describe('SkillService arena hits', () => {
  const tickDoc = (changes = {}) =>
    doc(1, { hits: 2, castMs: 400, tickMs: 300, cooldownMs: 6000, ...changes })

  test('ticks are scheduled after the cast time and every tick interval, minus the elapsed time', async () => {
    const { cast, arena } = setup(null, { bob: tickDoc() })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    cast('bob', shot(1, 1, NOW - 100))
    await vi.advanceTimersByTimeAsync(0)
    await Promise.resolve()
    await vi.advanceTimersByTimeAsync(299)
    expect(arena.skillTick).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(arena.skillTick).toHaveBeenCalledTimes(1)
    expect(arena.skillTick).toHaveBeenCalledWith(
      'bob',
      expect.objectContaining({ hits: 2 }),
      { x: 7, y: 8 },
      90,
    )
    await vi.advanceTimersByTimeAsync(300)
    expect(arena.skillTick).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(5000)
    expect(arena.skillTick).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })

  test('a spoofed fast second cast is ignored, even when it claims an old timestamp', async () => {
    const { cast, arena, clock } = setup(null, { bob: tickDoc({ hits: 1, castMs: 0 }) })
    cast('bob', shot(1, 1, NOW))
    await vi.waitFor(() => expect(arena.skillTick).toHaveBeenCalledTimes(1))
    clock.now = NOW + 1000
    cast('bob', shot(2, 1, NOW - 500_000))
    cast('bob', shot(3, 1, NOW + 1000))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(arena.skillTick).toHaveBeenCalledTimes(1)
    clock.now = NOW + 6000
    cast('bob', shot(4, 1, NOW + 6000))
    await vi.waitFor(() => expect(arena.skillTick).toHaveBeenCalledTimes(2))
  })

  test('a cast that claims to come from the future is ignored', async () => {
    const { cast, arena } = setup(null, { bob: tickDoc({ hits: 1, castMs: 0 }) })
    cast('bob', shot(1, 1, NOW + 30_000))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(arena.skillTick).not.toHaveBeenCalled()
  })

  test('a muted viewer still takes the hits but sees no effect', async () => {
    const { cast, arena, viewer, prefs } = setup(null, { bob: tickDoc({ hits: 1, castMs: 0 }) })
    prefs.set({ muted: true })
    cast('bob', shot(1))
    await vi.waitFor(() => expect(arena.skillTick).toHaveBeenCalledTimes(1))
    expect(viewer.playEffectAt).not.toHaveBeenCalled()
  })

  test('dispose cancels ticks that have not fired yet', async () => {
    const { cast, arena, service } = setup(null, { bob: tickDoc({ castMs: 1500 }) })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    cast('bob', shot(1, 1, NOW))
    await vi.advanceTimersByTimeAsync(0)
    await Promise.resolve()
    service.dispose()
    await vi.advanceTimersByTimeAsync(5000)
    expect(arena.skillTick).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  test('casting a defence or buff skill applies it to the caster', () => {
    const { service, arena } = setup(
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
})

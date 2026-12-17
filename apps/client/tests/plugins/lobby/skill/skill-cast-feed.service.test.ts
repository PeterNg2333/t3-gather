import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { doc, NOW, setupSkills, shot } from './skill-service.fixture.ts'

const settle = () => new Promise((resolve) => setTimeout(resolve, 30))

beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: false })))
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('SkillCastFeed playback', () => {
  test('a cold teammate revision plays without reading their Firestore document', async () => {
    const { cast, viewer, data } = setupSkills(null, { bob: doc(2) })
    cast('bob', shot(1, 2))
    await vi.waitFor(() => expect(viewer.playSkill).toHaveBeenCalledTimes(1))
    expect(data.watchDoc.mock.calls.map(([ref]) => ref.id)).toEqual(['alice'])
  })

  test('a teammate cast fetches each part once per revision and plays it aimed at their position', async () => {
    const { cast, viewer, fetches } = setupSkills(null, { bob: doc(2) })
    cast('bob', shot(1, 2))
    await vi.waitFor(() => expect(viewer.playSkill).toHaveBeenCalledTimes(1))
    expect(viewer.playSkill).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Ember Lance' }),
      expect.objectContaining({ x: 7, y: 8, a: 90 }),
      { reduced: false, skipMs: 500 },
    )
    cast('bob', shot(2, 2, NOW - 10))
    await settle()
    expect(fetches).toEqual(['bob'])
  })

  test('a cast for an older revision than the saved doc is ignored', async () => {
    const { cast, viewer } = setupSkills(null, { bob: doc(5) })
    cast('bob', shot(1, 4))
    await settle()
    expect(viewer.playSkill).not.toHaveBeenCalled()
  })

  test('an atomic body supplies the cast revision without listening to stale Firestore snapshots', async () => {
    const { cast, viewer } = setupSkills(null, { bob: [doc(1), doc(2, { name: 'Frost Fan' })] })
    cast('bob', shot(1, 2))
    await vi.waitFor(() => expect(viewer.playSkill).toHaveBeenCalledTimes(1))
    expect(viewer.playSkill).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Frost Fan' }),
      expect.anything(),
      expect.anything(),
    )
  })

  test('a cast without a saved doc is ignored', async () => {
    const { cast, viewer } = setupSkills(null, {})
    vi.useFakeTimers()
    cast('eve', shot(1))
    await vi.advanceTimersByTimeAsync(5000)
    expect(viewer.playSkill).not.toHaveBeenCalled()
  })

  test('casts that come faster than the skill cooldown are ignored', async () => {
    const { cast, viewer } = setupSkills(null, { bob: doc(1) })
    cast('bob', shot(1, 1, NOW - 1000))
    await vi.waitFor(() => expect(viewer.playSkill).toHaveBeenCalledTimes(1))
    cast('bob', shot(2, 1, NOW - 500))
    await settle()
    expect(viewer.playSkill).toHaveBeenCalledTimes(1)
  })

  test('muted viewers do not see teammate skills and the same cast is not played twice', async () => {
    const { cast, viewer, prefs } = setupSkills(null, { bob: doc(1), carol: doc(1) })
    prefs.set({ muted: true })
    cast('bob', shot(1))
    await settle()
    expect(viewer.playSkill).not.toHaveBeenCalled()
    prefs.set({ muted: false })
    cast('carol', shot(1))
    cast('carol', shot(1))
    await vi.waitFor(() => expect(viewer.playSkill).toHaveBeenCalledTimes(1))
    await settle()
    expect(viewer.playSkill).toHaveBeenCalledTimes(1)
  })

  test('a saved doc that breaks the rules is cleaned before it is played', async () => {
    const hostile = doc(1, { damage: 30, hits: 5, cooldownMs: 4000 })
    const { cast, viewer } = setupSkills(null, { bob: hostile })
    cast('bob', shot(1))
    await vi.waitFor(() => expect(viewer.playSkill).toHaveBeenCalledTimes(1))
    expect(viewer.playSkill.mock.calls[0]![0]).toMatchObject({ damage: 3, hits: 5 })
  })

  test('signing out while a doc is loading cancels the watcher, plays nothing, and schedules no hits', async () => {
    const { cast, viewer, arena, signOut, activeFetches } = setupSkills(null, { bob: doc(1) })
    cast('bob', shot(1))
    expect(activeFetches()).toBe(1)
    signOut()
    await settle()
    expect(activeFetches()).toBe(0)
    expect(viewer.playSkill).not.toHaveBeenCalled()
    expect(arena.skillTick).not.toHaveBeenCalled()
  })

  test('a skill seen once is read from the cache, not the database', async () => {
    const first = setupSkills(null, { bob: doc(1) })
    first.cast('bob', shot(1))
    await vi.waitFor(() => expect(first.viewer.playSkill).toHaveBeenCalledTimes(1))
    expect(first.cache.peek('bob:1')).toMatchObject({ name: 'Ember Lance' })
  })
})

describe('SkillCastFeed arena hits', () => {
  const tickDoc = (changes = {}) =>
    doc(1, { hits: 2, castMs: 400, tickMs: 300, cooldownMs: 6000, ...changes })

  test('ticks are scheduled after the cast time and every tick interval, minus the elapsed time', async () => {
    const { cast, arena } = setupSkills(null, { bob: tickDoc() })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    cast('bob', shot(1, 1, NOW - 100))
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(299)
    expect(arena.skillTick).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(arena.skillTick).toHaveBeenCalledTimes(1)
    expect(arena.skillTick).toHaveBeenCalledWith(
      'bob',
      expect.objectContaining({ hits: 2 }),
      expect.objectContaining({ x: 7, y: 8, a: 90 }),
      true,
    )
    await vi.advanceTimersByTimeAsync(300)
    expect(arena.skillTick).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(5000)
    expect(arena.skillTick).toHaveBeenCalledTimes(2)
  })

  test('the status rides on hits only until one lands, so it applies once per cast', async () => {
    const { cast, arena } = setupSkills(null, { bob: tickDoc({ hits: 4, castMs: 0 }) })
    arena.skillTick.mockReturnValueOnce(false)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    cast('bob', shot(1, 1, NOW))
    await vi.advanceTimersByTimeAsync(2000)
    expect(arena.skillTick.mock.calls.map((call) => call[3])).toEqual([true, true, false, false])
  })

  test('a skill without a status never asks for one', async () => {
    const { cast, arena } = setupSkills(null, {
      bob: tickDoc({ hits: 2, castMs: 0, status: { type: 'none', magnitude: 0, durationMs: 0 } }),
    })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    cast('bob', shot(1, 1, NOW))
    await vi.advanceTimersByTimeAsync(2000)
    expect(arena.skillTick.mock.calls.map((call) => call[3])).toEqual([false, false])
  })

  test('a spoofed fast second cast is ignored, even when it claims an old timestamp', async () => {
    const { cast, arena, clock } = setupSkills(null, { bob: tickDoc({ hits: 1, castMs: 0 }) })
    cast('bob', shot(1, 1, NOW))
    await vi.waitFor(() => expect(arena.skillTick).toHaveBeenCalledTimes(1))
    clock.now = NOW + 1000
    cast('bob', shot(2, 1, NOW - 500_000))
    cast('bob', shot(3, 1, NOW + 1000))
    await settle()
    expect(arena.skillTick).toHaveBeenCalledTimes(1)
    clock.now = NOW + 20_000
    cast('bob', shot(4, 1, NOW + 20_000))
    await vi.waitFor(() => expect(arena.skillTick).toHaveBeenCalledTimes(2))
  })

  test('a cast that claims to come from the future is ignored', async () => {
    const { cast, arena } = setupSkills(null, { bob: tickDoc({ hits: 1, castMs: 0 }) })
    cast('bob', shot(1, 1, NOW + 30_000))
    await settle()
    expect(arena.skillTick).not.toHaveBeenCalled()
  })

  test('a muted viewer still takes the hits but sees no effect', async () => {
    const { cast, arena, viewer, prefs, readSkillPart, data } = setupSkills(null, {
      bob: tickDoc({ hits: 1, castMs: 0 }),
    })
    prefs.set({ muted: true })
    cast('bob', shot(1))
    await vi.waitFor(() => expect(arena.skillTick).toHaveBeenCalledTimes(1))
    expect(viewer.playSkill).not.toHaveBeenCalled()
    expect(readSkillPart).toHaveBeenCalledExactlyOnceWith('bob', 1, 'effect')
    expect(data.watchDoc.mock.calls.map(([ref]) => ref.id)).toEqual(['alice'])
  })

  test('missing visuals do not block damage and never fall back to Firestore', async () => {
    const { cast, arena, viewer, readSkillPart, data } = setupSkills(null, {
      bob: tickDoc({ hits: 1, castMs: 0 }),
    })
    const read = readSkillPart.getMockImplementation()!
    readSkillPart.mockImplementation((uid, revision, part) =>
      part === 'visual' ? Promise.resolve(null) : read(uid, revision, part),
    )
    cast('bob', shot(1))
    await vi.waitFor(() => expect(arena.skillTick).toHaveBeenCalledTimes(1))
    expect(viewer.playSkill).not.toHaveBeenCalled()
    expect(data.watchDoc.mock.calls.map(([ref]) => ref.id)).toEqual(['alice'])
  })

  test('30 cold teammate revisions produce zero teammate Firestore reads', async () => {
    const others = Object.fromEntries(
      Array.from({ length: 30 }, (_, index) => [`peer-${index}`, doc(index + 1)]),
    )
    const { cast, viewer, data } = setupSkills(null, others)
    Object.entries(others).forEach(([uid, skill]) => cast(uid, shot(1, skill.revision)))
    await vi.waitFor(() => expect(viewer.playSkill).toHaveBeenCalledTimes(30))
    expect(data.watchDoc.mock.calls.map(([ref]) => ref.id)).toEqual(['alice'])
  })

  test('dispose cancels ticks that have not fired yet', async () => {
    const { cast, arena, feed } = setupSkills(null, { bob: tickDoc({ castMs: 1500 }) })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    cast('bob', shot(1, 1, NOW))
    await vi.advanceTimersByTimeAsync(0)
    feed.dispose()
    await vi.advanceTimersByTimeAsync(5000)
    expect(arena.skillTick).not.toHaveBeenCalled()
  })

  test('keeps receiving teammate hits and visuals after the same session re-emits', async () => {
    const { cast, arena, viewer, refreshSession } = setupSkills(null, {
      bob: tickDoc({ hits: 1, castMs: 0 }),
    })
    refreshSession()
    cast('bob', shot(1))
    await vi.waitFor(() => expect(arena.skillTick).toHaveBeenCalledTimes(1))
    await vi.waitFor(() => expect(viewer.playSkill).toHaveBeenCalledTimes(1))
  })
})

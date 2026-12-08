import { vi } from 'vitest'
import type { Dispose, SessionPort } from '@/kernel/sdk.ts'
import { FxPrefs } from '@/plugins/lobby/fx/fx-prefs.service.ts'
import { SkillCastFeed } from '@/plugins/lobby/skill/skill-cast-feed.service.ts'
import { SkillService } from '@/plugins/lobby/skill/skill.service.ts'
import { SpecCache } from '@/plugins/lobby/cache/spec-cache.service.ts'
import type { SkillArena, SkillViewer } from '@/plugins/lobby/types.ts'
import type { SkillDoc, SkillSpec } from '@/shared/lobby/skill/skill.types.ts'
import { readSkillSpec } from '@/shared/lobby/skill/skill-spec.dto.ts'
import { skillOf } from '@tests/shared/lobby/skill/skill.fixture.ts'

const NOW = 1_700_000_000_000

type Receive = (doc: SkillDoc | null) => void
type Cast = { x: number; y: number; a: number; t: number; n: number; s: number; k: 'skill' }
type Others = Record<string, SkillDoc | null | readonly (SkillDoc | null)[]>

const setupSkills = (own: SkillDoc | null = null, others: Others = {}, clock = { now: NOW }) => {
  const arena = {
    skillTick: vi.fn<SkillArena['skillTick']>(() => true),
    applySelfStatus: vi.fn<SkillArena['applySelfStatus']>(),
  }
  const ownWatchers: Receive[] = []
  const fetches: string[] = []
  let activeFetches = 0
  const written: unknown[] = []
  const feedHandlers: { cast: (uid: string, cast: Cast) => void } = { cast: () => {} }
  const sessionListeners = new Set<(session: SessionPort | null) => void>()
  const castSkill = vi.fn(() => true)
  const data = {
    set: vi.fn(async (ref: unknown, value: unknown) => void written.push({ ref, value })),
    watchDoc: (ref: { id: string }, receive: Receive): Dispose => {
      if (ref.id === 'alice') {
        ownWatchers.push(receive)
        receive(own)
        return () => {}
      }
      fetches.push(ref.id)
      activeFetches += 1
      let active = true
      const answer = others[ref.id] ?? null
      const answers = Array.isArray(answer) ? answer : [answer]
      answers.forEach((next, index) =>
        setTimeout(() => {
          if (active) receive(next)
        }, index * 5),
      )
      return () => {
        if (!active) return
        active = false
        activeFetches -= 1
      }
    },
  }
  const presence = {
    now: () => clock.now,
    castSkill,
    watchSkillCasts: (handler: typeof feedHandlers.cast) => {
      feedHandlers.cast = handler
      return () => {}
    },
  }
  let session: SessionPort | null = {
    me: { uid: 'alice' },
    data,
    presence,
  } as unknown as SessionPort
  const ctx = {
    session: {
      get: () => session,
      subscribe: (listener: (session: SessionPort | null) => void) => {
        sessionListeners.add(listener)
        return () => sessionListeners.delete(listener)
      },
    },
  }
  const viewer = {
    selfPosition: () => ({ x: 3, y: 4 }),
    playSkill: vi.fn<SkillViewer['playSkill']>(() => true),
  }
  const prefs = new FxPrefs()
  const cache = new SpecCache<SkillSpec>({ name: 'test-skills', limit: 8, parse: readSkillSpec })
  const service = new SkillService(ctx, viewer, prefs, arena)
  const feed = new SkillCastFeed(ctx, viewer, prefs, arena, cache)
  return {
    arena,
    cache,
    castSkill,
    clock,
    data,
    feed,
    fetches,
    activeFetches: () => activeFetches,
    ownWatchers,
    prefs,
    service,
    viewer,
    written,
    cast: (uid: string, cast: Cast) => feedHandlers.cast(uid, cast),
    signOut: () => {
      session = null
      sessionListeners.forEach((listener) => listener(null))
    },
  }
}

const doc = (revision = 1, overrides: Partial<SkillSpec> = {}): SkillDoc => ({
  revision,
  generatedAt: NOW - 120_000,
  spec: skillOf(overrides),
})

const shot = (n: number, s = 1, t = NOW - 500): Cast => ({ k: 'skill', x: 7, y: 8, a: 90, t, n, s })

export { doc, NOW, setupSkills, shot }

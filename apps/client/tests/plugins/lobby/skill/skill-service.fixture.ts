import { vi } from 'vitest'
import type { Dispose, SessionPort } from '@/kernel/sdk.ts'
import { FxPrefs } from '@/plugins/lobby/fx/fx-prefs.service.ts'
import { SkillCastFeed } from '@/plugins/lobby/skill/skill-cast-feed.service.ts'
import { SkillService } from '@/plugins/lobby/skill/skill.service.ts'
import { SpecCache } from '@/plugins/lobby/cache/spec-cache.service.ts'
import type { SkillArena, SkillViewer } from '@/plugins/lobby/types.ts'
import type { SkillDoc, SkillEffect, SkillVisual } from '@/shared/lobby/skill/skill.types.ts'
import { skillParts, readSkillVisual } from '@/shared/lobby/skill/skill-spec.dto.ts'
import { readSkillEffect } from '@/shared/lobby/skill/skill-effect.dto.ts'
import type { SkillSpec } from '@/shared/lobby/skill/skill.types.ts'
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
    watchDoc: vi.fn((ref: { id: string }, receive: Receive): Dispose => {
      if (ref.id === 'alice') {
        ownWatchers.push(receive)
        receive(own)
        return () => {}
      }
      throw new Error('Teammate casts must not read Firestore documents.')
    }),
  }
  const readSkillPart = vi.fn((uid: string, revision: number, part: 'effect' | 'visual') => {
    if (part === 'effect') fetches.push(uid)
    activeFetches += 1
    const answer = others[uid] ?? null
    const current = Array.isArray(answer) ? answer.at(-1) : answer
    return new Promise<unknown>((resolve) => {
      setTimeout(() => {
        activeFetches -= 1
        resolve(current?.revision === revision ? skillParts(current.spec)[part] : null)
      }, 0)
    })
  })
  const presence = {
    now: () => clock.now,
    castSkill,
    readSkillPart,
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
  const cache = new SpecCache<SkillEffect>({
    name: 'test-skill-effects',
    limit: 8,
    parse: readSkillEffect,
  })
  const visuals = new SpecCache<SkillVisual>({
    name: 'test-skill-visuals',
    limit: 8,
    parse: readSkillVisual,
  })
  const service = new SkillService(ctx, viewer, prefs, arena)
  const feed = new SkillCastFeed(ctx, viewer, prefs, arena, cache, visuals)
  return {
    arena,
    cache,
    castSkill,
    clock,
    data,
    feed,
    fetches,
    readSkillPart,
    activeFetches: () => activeFetches,
    ownWatchers,
    prefs,
    service,
    viewer,
    written,
    cast: (uid: string, cast: Cast) => feedHandlers.cast(uid, cast),
    refreshSession: () => {
      if (!session) return
      session = { ...session }
      sessionListeners.forEach((listener) => listener(session))
    },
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

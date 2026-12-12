import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { SessionPort } from '@/kernel/sdk.ts'
import { SavedEffects } from '@/plugins/lobby/fx/saved-effects.service.ts'
import { readEffectSpec } from '@/shared/lobby/fx/fx-spec.dto.ts'
import type { EffectSpec } from '@/shared/lobby/fx/fx.types.ts'

const store = new Map<string, string>()

const effect = (name: string): EffectSpec =>
  readEffectSpec({
    v: 1,
    kind: 'effect',
    name,
    palette: { primary: '#ffffff', secondary: '#99ccff', glow: '#ffffff', gradient: 'none' },
    durationMs: 4000,
    shake: 0,
    flash: 0,
    layers: [
      {
        piece: 'pillar',
        anchor: 'caster',
        depth: 'body',
        motion: 'rise',
        motif: 'none',
        sprite: 'none',
        color: 'primary',
        blend: 'add',
        scale: 1,
        count: 1,
        startMs: 0,
        durationMs: 1000,
        spin: 0,
      },
    ],
  })!

const sessionFor = () => {
  let uid: string | null = 'alice'
  const listeners = new Set<(session: SessionPort | null) => void>()
  const get = () => (uid ? ({ me: { uid } } as unknown as SessionPort) : null)
  return {
    ctx: {
      session: {
        get,
        subscribe: (listener: (session: SessionPort | null) => void) => {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
      },
    },
    signIn: (next: string | null) => {
      uid = next
      listeners.forEach((listener) => listener(get()))
    },
    listeners,
  }
}

const names = (saved: SavedEffects) => saved.slots().map((slot) => slot?.spec.name ?? null)

beforeEach(() => {
  store.clear()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  })
})

afterEach(() => vi.unstubAllGlobals())

describe('SavedEffects', () => {
  test('starts with three empty slots', () => {
    const saved = new SavedEffects(sessionFor().ctx)
    expect(names(saved)).toEqual([null, null, null])
  })

  test('puts an effect into the chosen slot and replaces only that slot', () => {
    const saved = new SavedEffects(sessionFor().ctx)
    expect(saved.put(1, effect('A'))).toBe(true)
    expect(names(saved)).toEqual([null, 'A', null])
    expect(saved.put(0, effect('B'))).toBe(true)
    expect(saved.put(2, effect('C'))).toBe(true)
    expect(saved.put(1, effect('D'))).toBe(true)
    expect(names(saved)).toEqual(['B', 'D', 'C'])
  })

  test('rejects a slot outside 0 to 2', () => {
    const saved = new SavedEffects(sessionFor().ctx)
    for (const index of [-1, 3, 1.5, Number.NaN]) expect(saved.put(index, effect('X'))).toBe(false)
    expect(names(saved)).toEqual([null, null, null])
  })

  test('keeps slots per user, across reloads, and notifies listeners', () => {
    const session = sessionFor()
    const saved = new SavedEffects(session.ctx)
    const seen = vi.fn()
    saved.subscribe(seen)
    saved.put(0, effect('Aurora'))
    expect(seen).toHaveBeenCalledTimes(1)
    session.signIn('bob')
    expect(names(saved)).toEqual([null, null, null])
    session.signIn('alice')
    expect(names(saved)).toEqual(['Aurora', null, null])
    const reloaded = new SavedEffects(sessionFor().ctx)
    expect(names(reloaded)).toEqual(['Aurora', null, null])
  })

  test('a second tab saving a different slot or signing out preserves the first save', () => {
    const first = new SavedEffects(sessionFor().ctx)
    const session = sessionFor()
    const second = new SavedEffects(session.ctx)
    first.put(0, effect('Aurora'))
    second.put(1, effect('Bloom'))
    session.signIn(null)
    expect(names(new SavedEffects(sessionFor().ctx))).toEqual(['Aurora', 'Bloom', null])
  })

  test('does not save while signed out and stops following the session on dispose', () => {
    const session = sessionFor()
    const saved = new SavedEffects(session.ctx)
    session.signIn(null)
    expect(saved.put(0, effect('Lost'))).toBe(false)
    expect(names(saved)).toEqual([null, null, null])
    saved.dispose()
    expect(session.listeners.size).toBe(0)
  })

  test('drops corrupt, invalid, or extra stored slots and survives broken storage', () => {
    store.set(
      'gather:fx-saved',
      JSON.stringify({
        state: {
          byUser: {
            alice: [
              { spec: { kind: 'nope' }, savedAt: 1 },
              null,
              { spec: effect('Kept'), savedAt: 2 },
              { spec: effect('Extra'), savedAt: 3 },
            ],
          },
        },
        version: 1,
      }),
    )
    expect(names(new SavedEffects(sessionFor().ctx))).toEqual([null, null, 'Kept'])
    store.set('gather:fx-saved', '{not json')
    expect(names(new SavedEffects(sessionFor().ctx))).toEqual([null, null, null])
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
      removeItem: () => {},
    })
    const blocked = new SavedEffects(sessionFor().ctx)
    expect(blocked.put(0, effect('Memory'))).toBe('temporary')
    expect(names(blocked)).toEqual(['Memory', null, null])
    expect(names(new SavedEffects(sessionFor().ctx))).toEqual([null, null, null])
  })
})

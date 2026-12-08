import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { FxPrefs } from '@/plugins/lobby/fx/fx-prefs.service.ts'

const store = new Map<string, string>()

beforeEach(() => {
  store.clear()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  })
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
})

afterEach(() => vi.unstubAllGlobals())

describe('FxPrefs', () => {
  test('defaults to the system reduced-motion setting', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const prefs = new FxPrefs()
    prefs.useUser('alice')
    expect(prefs.get()).toEqual({ reduceFlashing: true, muted: false })
  })

  test('keeps choices per user and notifies listeners', () => {
    const prefs = new FxPrefs()
    const seen: boolean[] = []
    prefs.subscribe((state) => seen.push(state.muted))
    prefs.useUser('alice')
    prefs.set({ muted: true })
    prefs.useUser('bob')
    expect(prefs.get().muted).toBe(false)
    prefs.useUser('alice')
    expect(prefs.get().muted).toBe(true)
    expect(seen).toContain(true)
  })

  test('ignores corrupt storage and survives a throwing storage', () => {
    store.set('gather:fx-prefs', '{not json')
    const prefs = new FxPrefs()
    prefs.useUser('alice')
    expect(prefs.get().muted).toBe(false)
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
      removeItem: () => {},
    })
    prefs.useUser('bob')
    expect(() => prefs.set({ reduceFlashing: true })).not.toThrow()
    expect(prefs.get().reduceFlashing).toBe(true)
  })

  test('ignores stored values of the wrong type', () => {
    store.set(
      'gather:fx-prefs',
      JSON.stringify({
        state: { byUser: { alice: { muted: 'yes', reduceFlashing: 1 } } },
        version: 1,
      }),
    )
    const prefs = new FxPrefs()
    prefs.useUser('alice')
    expect(prefs.get()).toEqual({ reduceFlashing: false, muted: false })
  })

  test('choices survive a reload and are stored once for all users', () => {
    const first = new FxPrefs()
    first.useUser('alice')
    first.set({ muted: true })
    first.useUser('bob')
    first.set({ reduceFlashing: true })
    const reloaded = new FxPrefs()
    reloaded.useUser('alice')
    expect(reloaded.get()).toEqual({ reduceFlashing: false, muted: true })
    reloaded.useUser('bob')
    expect(reloaded.get()).toEqual({ reduceFlashing: true, muted: false })
    expect([...store.keys()]).toEqual(['gather:fx-prefs'])
  })

  test('signed-out choices are not saved for anyone', () => {
    const prefs = new FxPrefs()
    prefs.set({ muted: true })
    prefs.useUser('alice')
    expect(prefs.get().muted).toBe(false)
  })
})

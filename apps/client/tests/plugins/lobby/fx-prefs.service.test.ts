import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { FxPrefs } from '@/plugins/lobby/fx-prefs.service.ts'

const store = new Map<string, string>()

beforeEach(() => {
  store.clear()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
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
    store.set('gather:fx-prefs:alice', '{not json')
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
    })
    prefs.useUser('bob')
    expect(() => prefs.set({ reduceFlashing: true })).not.toThrow()
    expect(prefs.get().reduceFlashing).toBe(true)
  })

  test('ignores stored values of the wrong type', () => {
    store.set('gather:fx-prefs:alice', JSON.stringify({ muted: 'yes', reduceFlashing: 1 }))
    const prefs = new FxPrefs()
    prefs.useUser('alice')
    expect(prefs.get()).toEqual({ reduceFlashing: false, muted: false })
  })
})

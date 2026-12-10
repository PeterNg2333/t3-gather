import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { SpecCache } from '@/plugins/lobby/cache/spec-cache.service.ts'

const stored = new Map<string, string>()
const parse = (value: unknown) =>
  typeof value === 'object' && value !== null && 'name' in value && typeof value.name === 'string'
    ? { name: value.name }
    : null
const cacheOf = (limit = 3) => new SpecCache({ name: 'test-cache', limit, parse })

beforeEach(() => {
  stored.clear()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  })
})

afterEach(() => vi.unstubAllGlobals())

describe('SpecCache', () => {
  test('a loaded spec is kept across page loads, so the next load makes no request', async () => {
    const fetch = vi.fn(async () => ({ name: 'Ember' }))
    expect(await cacheOf().load('bob:1', fetch)).toEqual({ name: 'Ember' })
    expect(await cacheOf().load('bob:1', fetch)).toEqual({ name: 'Ember' })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  test('two loads at the same time share one request', async () => {
    const cache = cacheOf()
    const fetch = vi.fn(async () => ({ name: 'Ember' }))
    await Promise.all([cache.load('bob:1', fetch), cache.load('bob:1', fetch)])
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  test('the oldest entries are evicted past the limit', async () => {
    const cache = cacheOf(2)
    for (const key of ['a', 'b', 'c']) await cache.load(key, async () => ({ name: key }))
    expect(cache.peek('a')).toBeNull()
    expect(cache.peek('c')).toEqual({ name: 'c' })
    expect(Object.keys(JSON.parse(stored.get('test-cache')!).state.entries)).toEqual(['b', 'c'])
  })

  test('missing, invalid or failed answers are not cached and resolve to null', async () => {
    const cache = cacheOf()
    expect(await cache.load('a', async () => null)).toBeNull()
    expect(await cache.load('b', async () => ({ nope: true }))).toBeNull()
    expect(await cache.load('c', () => Promise.reject(new Error('offline')))).toBeNull()
    const retry = vi.fn(async () => ({ name: 'later' }))
    expect(await cache.load('c', retry)).toEqual({ name: 'later' })
  })

  test('corrupt or tampered storage is ignored', async () => {
    stored.set('test-cache', '{broken')
    expect(cacheOf().peek('a')).toBeNull()
    stored.set(
      'test-cache',
      JSON.stringify({ state: { entries: { a: { name: 7 } }, order: ['a'] }, version: 1 }),
    )
    const fetch = vi.fn(async () => ({ name: 'fresh' }))
    expect(await cacheOf().load('a', fetch)).toEqual({ name: 'fresh' })
  })

  test('a full or blocked storage never breaks loading', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
      removeItem: () => {},
    })
    expect(await cacheOf().load('a', async () => ({ name: 'Ember' }))).toEqual({ name: 'Ember' })
  })
})

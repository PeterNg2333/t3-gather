import { afterEach, describe, expect, test, vi } from 'vitest'
import { createStore } from 'zustand/vanilla'
import type { Readable, SessionPort } from '@/kernel/sdk.ts'
import { readActivity } from '@/plugins/t3-link/activity.helper.ts'
import { T3_LINK_CONFIG } from '@/plugins/t3-link/constants.ts'
import { T3LinkService } from '@/plugins/t3-link/t3-link.service.ts'

const setup = (optedIn = false) => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
  const store = createStore<SessionPort | null>()(() => ({ me: { uid: 'alice' } }) as SessionPort)
  const session: Readable<SessionPort | null> = { get: store.getState, subscribe: store.subscribe }
  const values = new Map<string, string>()
  if (optedIn) values.set(`${T3_LINK_CONFIG.preferencePrefix}alice`, 'true')
  const fetch = vi.fn<typeof globalThis.fetch>(
    async () => new Response(JSON.stringify({ active: true, at: Date.now() })),
  )
  const emit = vi.fn()
  const authorize = vi.fn()
  const link = new T3LinkService({
    session,
    fetch,
    emit,
    authorize,
    storage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => {
        values.set(key, value)
      },
      removeItem: (key) => {
        values.delete(key)
      },
    },
  })
  return { link, emit, authorize, fetch, values, signOut: () => store.setState(null, true) }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('Link to T3', () => {
  test('does nothing until Connect, persists opt-in, and emits actual sampled activity', async () => {
    const { link, emit, authorize, fetch, values } = setup()
    expect(fetch).not.toHaveBeenCalled()
    link.connect()
    await vi.advanceTimersByTimeAsync(0)
    expect(authorize).toHaveBeenCalledTimes(1)
    expect(values.get(`${T3_LINK_CONFIG.preferencePrefix}alice`)).toBe('true')
    expect(fetch).toHaveBeenCalledWith(
      'http://127.0.0.1:17879/activity',
      expect.objectContaining({ credentials: 'omit', redirect: 'error' }),
    )
    expect(emit).toHaveBeenLastCalledWith({ active: true, at: Date.now() })
    expect(link.get().status).toBe('active')
    await vi.advanceTimersByTimeAsync(T3_LINK_CONFIG.pollMs)
    expect(fetch).toHaveBeenCalledTimes(2)
    link.disconnect()
    expect(emit).toHaveBeenLastCalledWith({ active: false, at: Date.now() })
    expect(values.size).toBe(0)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetch).toHaveBeenCalledTimes(2)
    link.dispose()
  })

  test('saved opt-in resumes polling without opening another authorization tab', async () => {
    const { link, fetch, authorize } = setup(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(authorize).not.toHaveBeenCalled()
    link.dispose()
  })

  test('polls every 30 seconds without clearing a healthy link between samples', async () => {
    const { link, fetch, emit } = setup(true)
    await vi.advanceTimersByTimeAsync(0)
    emit.mockClear()
    await vi.advanceTimersByTimeAsync(29_999)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(link.get().status).toBe('active')
    await vi.advanceTimersByTimeAsync(60_001)
    expect(fetch).toHaveBeenCalledTimes(4)
    expect(emit.mock.calls.every(([activity]) => activity.active)).toBe(true)
    link.dispose()
  })

  test('OAuth loss and stale replies emit inactive instead of retaining activity', async () => {
    const { link, fetch, emit } = setup()
    link.connect()
    await vi.advanceTimersByTimeAsync(0)
    fetch.mockResolvedValueOnce(new Response('{}', { status: 401 }))
    await vi.advanceTimersByTimeAsync(T3_LINK_CONFIG.pollMs)
    expect(link.get().status).toBe('approval')
    expect(emit).toHaveBeenLastCalledWith({ active: false, at: Date.now() })
    fetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ active: true, at: Date.now() - T3_LINK_CONFIG.staleMs - 1 })),
    )
    await vi.advanceTimersByTimeAsync(T3_LINK_CONFIG.pollMs)
    expect(link.get().status).toBe('unavailable')
    expect(emit).toHaveBeenLastCalledWith({ active: false, at: Date.now() })
    link.dispose()
  })

  test('sign-out aborts an in-flight request and ignores its late active response', async () => {
    const { link, fetch, emit, signOut } = setup()
    const pending = Promise.withResolvers<Response>()
    fetch.mockReturnValueOnce(pending.promise)
    link.connect()
    const signal = fetch.mock.calls[0][1]!.signal!
    signOut()
    expect(signal.aborted).toBe(true)
    pending.resolve(new Response(JSON.stringify({ active: true, at: Date.now() })))
    await vi.advanceTimersByTimeAsync(0)
    expect(link.get().status).toBe('off')
    expect(emit).toHaveBeenLastCalledWith({ active: false, at: Date.now() })
    expect(emit.mock.calls.some(([activity]) => activity.active)).toBe(false)
    link.dispose()
  })

  test('activity payload rejects invalid and future samples', () => {
    expect(() => readActivity({ active: 'yes', at: 100 }, 100)).toThrow()
    expect(() => readActivity({ active: true, at: Infinity }, 100)).toThrow()
    expect(() => readActivity({ active: true, at: 100_000 }, 100)).toThrow()
    expect(readActivity({ active: false, at: 100 }, 100)).toEqual({ active: false, at: 100 })
  })
})

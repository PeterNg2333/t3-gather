import { afterEach, describe, expect, test, vi } from 'vitest'
import { createEventBus, type KernelEvents as BusEvents, type SessionPort } from '@/kernel/sdk.ts'
import { GenerationService } from '@/plugins/t3-link/generation.service.ts'
import { FX_TIMING } from '@/shared/lobby/fx/fx.constants.ts'
import type { KernelEvents } from '@/shared/types.ts'

type Reply = KernelEvents['generate:reply']

const REQUEST = {
  id: 'effect-1234',
  kind: 'effect' as const,
  prompt: 'snow',
  attempt: 1 as const,
}

const setup = (fetcher: typeof fetch, signedIn = true) => {
  const kernel = {
    events: createEventBus<BusEvents>(),
    session: {
      get: () => (signedIn ? ({ me: { uid: 'alice' } } as SessionPort) : null),
      subscribe: () => () => {},
    },
  }
  const replies: Reply[] = []
  kernel.events.on('generate:reply', (reply) => replies.push(reply))
  const service = new GenerationService(kernel, fetcher)
  return { kernel, service, replies }
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

afterEach(() => {
  vi.useRealTimers()
})

describe('GenerationService', () => {
  test('posts exactly the request fields and relays a valid payload', async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      json({ id: REQUEST.id, kind: 'effect', payload: { v: 1 } }),
    )
    const { kernel, replies } = setup(fetcher)
    kernel.events.emit('generate:request', {
      ...REQUEST,
      attempt: 2,
      repairHints: ['a: wrong type'],
    })
    await vi.waitFor(() => expect(replies).toHaveLength(1))
    const [url, init] = fetcher.mock.calls[0]!
    expect(url).toBe('http://127.0.0.1:17879/gen/ask')
    expect(init).toMatchObject({
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
    })
    expect(JSON.parse(String(init!.body))).toEqual({
      id: REQUEST.id,
      kind: 'effect',
      prompt: 'snow',
      attempt: 2,
      repairHints: ['a: wrong type'],
    })
    expect(replies[0]).toEqual({ id: REQUEST.id, kind: 'effect', payload: { v: 1 } })
  })

  test.each([
    ['NOT_CONFIGURED', 503, 'NOT_CONFIGURED'],
    ['BUSY', 409, 'BUSY'],
    ['T3_NEEDS_INPUT', 503, 'T3_NEEDS_INPUT'],
    ['T3_INCOMPLETE', 503, 'T3_INCOMPLETE'],
    ['INVALID_REPLY', 503, 'INVALID_REPLY'],
    ['SOMETHING_ELSE', 503, 'T3_UNAVAILABLE'],
  ])('maps helper error %s to %s', async (code, status, expected) => {
    const { kernel, replies } = setup(async () => json({ error: code }, status))
    kernel.events.emit('generate:request', REQUEST)
    await vi.waitFor(() => expect(replies).toHaveLength(1))
    expect(replies[0]!.error).toBe(expected)
    expect(replies[0]!.payload).toBeUndefined()
  })

  test.each([403, 404, 405])('treats HTTP %i as an outdated helper', async (status) => {
    const { kernel, replies } = setup(async () => json({ error: 'x' }, status))
    kernel.events.emit('generate:request', REQUEST)
    await vi.waitFor(() => expect(replies).toHaveLength(1))
    expect(replies[0]!.error).toBe('HELPER_OUTDATED')
  })

  test('a network failure means the link was lost', async () => {
    const { kernel, replies } = setup(async () => {
      throw new TypeError('Failed to fetch')
    })
    kernel.events.emit('generate:request', REQUEST)
    await vi.waitFor(() => expect(replies).toHaveLength(1))
    expect(replies[0]!.error).toBe('LINK_LOST')
  })

  test.each([
    ['wrong id', { id: 'other-12345', kind: 'effect', payload: { v: 1 } }],
    ['wrong kind', { id: REQUEST.id, kind: 'skill', payload: { v: 1 } }],
    ['array payload', { id: REQUEST.id, kind: 'effect', payload: [] }],
    ['missing payload', { id: REQUEST.id, kind: 'effect' }],
    ['huge payload', { id: REQUEST.id, kind: 'effect', payload: { a: 'x'.repeat(17_000) } }],
    ['not an object', 'text'],
  ])('rejects a malformed 200 reply: %s', async (_label, body) => {
    const { kernel, replies } = setup(async () => json(body))
    kernel.events.emit('generate:request', REQUEST)
    await vi.waitFor(() => expect(replies).toHaveLength(1))
    expect(replies[0]!.error).toBe('INVALID_REPLY')
  })

  test('a non-JSON body is an invalid reply on success and unavailable on failure', async () => {
    for (const [status, expected] of [
      [200, 'INVALID_REPLY'],
      [500, 'T3_UNAVAILABLE'],
    ] as const) {
      const { kernel, replies } = setup(async () => new Response('oops', { status }))
      kernel.events.emit('generate:request', REQUEST)
      await vi.waitFor(() => expect(replies).toHaveLength(1))
      expect(replies[0]!.error).toBe(expected)
    }
  })

  test('times out after one attempt window', async () => {
    vi.useFakeTimers()
    const { kernel, replies } = setup(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          )
        }),
    )
    kernel.events.emit('generate:request', REQUEST)
    await vi.advanceTimersByTimeAsync(FX_TIMING.attemptTimeoutMs - 1)
    expect(replies).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(2)
    expect(replies).toEqual([{ id: REQUEST.id, kind: 'effect', error: 'TIMEOUT' }])
  })

  test('cancel aborts the request and reports CANCELLED once', async () => {
    const signals: AbortSignal[] = []
    const { kernel, replies } = setup(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          signals.push(init!.signal!)
          init!.signal!.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          )
        }),
    )
    kernel.events.emit('generate:request', REQUEST)
    await vi.waitFor(() => expect(signals).toHaveLength(1))
    kernel.events.emit('generate:cancel', { id: REQUEST.id })
    await vi.waitFor(() => expect(replies).toHaveLength(1))
    expect(signals[0]!.aborted).toBe(true)
    expect(replies[0]!.error).toBe('CANCELLED')
  })

  test('losing the link mid-request aborts it as LINK_LOST', async () => {
    const { kernel, replies } = setup(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          )
        }),
    )
    kernel.events.emit('generate:request', REQUEST)
    kernel.events.emit('t3:link-status', { ready: true, reason: 'ok' })
    expect(replies).toHaveLength(0)
    kernel.events.emit('t3:link-status', { ready: false, reason: 'unavailable' })
    await vi.waitFor(() => expect(replies).toHaveLength(1))
    expect(replies[0]!.error).toBe('LINK_LOST')
  })

  test('ignores duplicate ids, signed-out sessions, and anything after dispose', async () => {
    const fetcher = vi.fn<typeof fetch>(() => new Promise(() => {}))
    const out = setup(fetcher, false)
    out.kernel.events.emit('generate:request', REQUEST)
    expect(fetcher).not.toHaveBeenCalled()
    const live = setup(fetcher)
    live.kernel.events.emit('generate:request', REQUEST)
    live.kernel.events.emit('generate:request', REQUEST)
    expect(fetcher).toHaveBeenCalledTimes(1)
    live.service.dispose()
    live.kernel.events.emit('generate:request', { ...REQUEST, id: 'effect-9999' })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})

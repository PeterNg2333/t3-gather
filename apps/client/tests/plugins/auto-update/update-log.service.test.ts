import { afterEach, describe, expect, test, vi } from 'vitest'
import type { DataPort } from '@/kernel/sdk.ts'
import { UPDATE_LOG } from '@/plugins/auto-update/update-log.catalog.ts'
import { createUpdateLogService, updateLogKey } from '@/plugins/auto-update/update-log.service.ts'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('update log catalog', () => {
  test('lists unique release ids with strictly descending revisions so newer releases open for existing users', () => {
    const ids = new Set<string>()
    for (let index = 0; index < UPDATE_LOG.length; index += 1) {
      const current = UPDATE_LOG[index]!
      expect(ids.has(current.id)).toBe(false)
      ids.add(current.id)
      const previous = UPDATE_LOG[index + 1]
      if (previous) {
        expect(current.revision).toBeGreaterThan(previous.revision)
      }
    }
  })
})

describe('update log read marker', () => {
  test('keeps a newer tab receipt when an older in-flight save completes after that tab closes', async () => {
    const values = new Map<string, string>()
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value)
      },
    }
    const old = createUpdateLogService(storage)
    const completion = Promise.withResolvers<{ releaseId: string; revision: number }>()
    const oldData = {
      transact: vi.fn(() => completion.promise),
      watchDoc: () => () => {},
    } as unknown as DataPort
    const stop = old.watch(
      oldData,
      'alice',
      () => {},
      () => {},
    )
    old.acknowledge(oldData, 'alice', 'release-11', 11)
    const fresh = createUpdateLogService(storage)
    fresh.acknowledge({} as DataPort, 'alice', 'release-12', 12)
    stop()
    completion.resolve({ releaseId: 'release-11', revision: 11 })
    await vi.waitFor(() => expect(old.isUnread('alice', 'release-12', 12)).toBe(false))
    await Promise.resolve()
    expect(JSON.parse(values.get('gather:update-log-pending:alice')!)).toEqual({
      releaseId: 'release-12',
      revision: 12,
    })
    expect(JSON.parse(values.get(updateLogKey('alice'))!)).toEqual({
      releaseId: 'release-12',
      revision: 12,
    })
    const reloaded = createUpdateLogService(storage)
    const resumed = {
      transact: vi.fn(async () => ({ releaseId: 'release-12', revision: 12 })),
      watchDoc: () => () => {},
    } as unknown as DataPort
    const stopResumed = reloaded.watch(
      resumed,
      'alice',
      () => {},
      () => {},
    )
    await vi.waitFor(() => expect(values.get('gather:update-log-pending:alice')).toBe('null'))
    expect(resumed.transact).toHaveBeenCalledOnce()
    stopResumed()
  })

  test('preserves legacy read markers while older builds cannot overwrite a newer local receipt', () => {
    const values = new Map<string, string>([['gather:update-log:alice', 'legacy-release']])
    const notes = createUpdateLogService({
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => {
        values.set(key, value)
      },
    })
    expect(notes.isUnread('alice', 'legacy-release', 0)).toBe(false)
    notes.markRead('alice', 'release-12', 12)
    values.set('gather:update-log:alice', JSON.stringify({ releaseId: 'release-11', revision: 11 }))
    expect(notes.isUnread('alice', 'release-12', 12)).toBe(false)
    expect(JSON.parse(values.get(updateLogKey('alice'))!).revision).toBe(12)
  })

  test('acknowledges locally while one deduplicated receipt is still pending', async () => {
    const values = new Map<string, string>()
    const notes = createUpdateLogService({
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => {
        values.set(key, value)
      },
    })
    let finish: (marker: { releaseId: string; revision: number }) => void = () => {}
    const transact = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const data = { transact, watchDoc: () => () => {} } as unknown as DataPort
    const stop = notes.watch(
      data,
      'alice',
      () => {},
      () => {},
    )
    notes.acknowledge(data, 'alice', 'release-1', 1)
    notes.acknowledge(data, 'alice', 'release-1', 1)
    expect(notes.isUnread('alice', 'release-1', 1)).toBe(false)
    expect(notes.isUnread('bob', 'release-1', 1)).toBe(true)
    expect(transact).toHaveBeenCalledOnce()
    finish({ releaseId: 'release-1', revision: 1 })
    await vi.waitFor(() => expect(values.get('gather:update-log-pending:alice')).toBe('null'))
    notes.acknowledge(data, 'alice', 'release-1', 1)
    expect(transact).toHaveBeenCalledOnce()
    stop()
  })

  test('bounds receipt retries and resumes the durable outbox on reconnect', async () => {
    vi.useFakeTimers()
    const online = new EventTarget()
    vi.stubGlobal('window', online)
    const values = new Map<string, string>()
    const notes = createUpdateLogService({
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => {
        values.set(key, value)
      },
    })
    const transact = vi.fn().mockRejectedValue(new Error('offline'))
    const data = { transact, watchDoc: () => () => {} } as unknown as DataPort
    const stop = notes.watch(
      data,
      'alice',
      () => {},
      () => {},
    )
    notes.acknowledge(data, 'alice', 'release-1', 1)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(transact).toHaveBeenCalledTimes(4)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(transact).toHaveBeenCalledTimes(4)
    expect(JSON.parse(values.get('gather:update-log-pending:alice')!)).toEqual({
      releaseId: 'release-1',
      revision: 1,
    })
    transact.mockResolvedValue({ releaseId: 'release-1', revision: 1 })
    online.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(transact).toHaveBeenCalledTimes(5)
    expect(values.get('gather:update-log-pending:alice')).toBe('null')
    stop()
    online.dispatchEvent(new Event('online'))
    expect(transact).toHaveBeenCalledTimes(5)
  })

  test('replays an unsent receipt after reload and preserves cross-device acknowledgement', async () => {
    const values = new Map<string, string>()
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value)
      },
    }
    const offline = createUpdateLogService(storage)
    offline.acknowledge({} as DataPort, 'alice', 'release-1', 1)
    const reloaded = createUpdateLogService(storage)
    const transact = vi.fn(async () => ({ releaseId: 'release-1', revision: 1 }))
    const data = { transact, watchDoc: () => () => {} } as unknown as DataPort
    const stop = reloaded.watch(
      data,
      'alice',
      () => {},
      () => {},
    )
    await vi.waitFor(() => expect(values.get('gather:update-log-pending:alice')).toBe('null'))
    expect(transact).toHaveBeenCalledOnce()
    stop()
    const other = createUpdateLogService({ getItem: () => null, setItem: () => {} })
    const remote = {
      watchDoc: (_ref: unknown, receive: (value: unknown) => void) => {
        receive({ updateLogRead: { releaseId: 'release-1', revision: 1 } })
        return () => {}
      },
    } as unknown as DataPort
    const stopRemote = other.watch(
      remote,
      'alice',
      () => {},
      () => {},
    )
    expect(other.isUnread('alice', 'release-1', 1)).toBe(false)
    expect(other.isUnread('alice', 'release-2', 2)).toBe(true)
    stopRemote()
  })
  test('automatic acknowledgement and Got it share one pending save and retry after failure', async () => {
    const notes = createUpdateLogService({ getItem: () => null, setItem: () => {} })
    let finish: (marker: { releaseId: string; revision: number }) => void = () => {}
    const transact = vi.fn(
      () =>
        new Promise<{ releaseId: string; revision: number }>((resolve) => {
          finish = resolve
        }),
    )
    const data = { transact } as unknown as DataPort
    const first = notes.saveRead(data, 'alice', 'release-1', 1)
    const second = notes.saveRead(data, 'alice', 'release-1', 1)
    expect(second).toBe(first)
    expect(transact).toHaveBeenCalledOnce()
    finish({ releaseId: 'release-1', revision: 1 })
    await Promise.all([first, second])
    expect(notes.isUnread('alice', 'release-1', 1)).toBe(false)
    transact.mockRejectedValueOnce(new Error('offline'))
    await expect(notes.saveRead(data, 'alice', 'release-2', 2)).rejects.toThrow('offline')
    const retry = notes.saveRead(data, 'alice', 'release-2', 2)
    finish({ releaseId: 'release-2', revision: 2 })
    await retry
    expect(transact).toHaveBeenCalledTimes(3)
  })

  test('an older tab cannot make an acknowledged newer release unread again', () => {
    const values = new Map<string, string>()
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value)
      },
    }
    const notes = createUpdateLogService(storage)
    notes.markRead('alice', 'new-release', 2)
    notes.markRead('alice', 'old-release', 1)
    expect(notes.isUnread('alice', 'new-release', 2)).toBe(false)
    expect(notes.isUnread('alice', 'old-release', 1)).toBe(false)
    expect(createUpdateLogService(storage).isUnread('alice', 'new-release', 2)).toBe(false)
    expect(notes.isUnread('alice', 'future-release', 3)).toBe(true)
  })
  test('keeps unread releases separate by account and shows later releases', () => {
    const values = new Map<string, string>()
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value)
      },
    }
    const notes = createUpdateLogService(storage)
    expect(notes.isUnread('alice', 'release-1', 1)).toBe(true)
    notes.markRead('alice', 'release-1', 1)
    expect(notes.isUnread('alice', 'release-1', 1)).toBe(false)
    expect(notes.isUnread('bob', 'release-1', 1)).toBe(true)
    expect(notes.isUnread('alice', 'release-2', 2)).toBe(true)
    expect(createUpdateLogService(storage).isUnread('alice', 'release-1', 1)).toBe(false)
    expect(JSON.parse(values.get(updateLogKey('alice'))!)).toEqual({
      releaseId: 'release-1',
      revision: 1,
    })
  })

  test('does not break startup when browser storage is blocked', () => {
    const notes = createUpdateLogService({
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    })
    expect(notes.isUnread('alice', 'release-1', 1)).toBe(true)
    expect(() => notes.markRead('alice', 'release-1', 1)).not.toThrow()
    expect(notes.isUnread('alice', 'release-1', 1)).toBe(false)
  })
})

import { describe, expect, test, vi } from 'vitest'
import { createTally } from '#e2e/budget/probe/firestore-tally.ts'

const server = { fromCache: false, hasPendingWrites: false }
const querySnapshot = (changes: number, metadata = server) => ({
  metadata,
  docChanges: () => Array.from({ length: changes }),
})

describe('Firestore budget tally', () => {
  test('counted operations add one unit per call and keep the original result', () => {
    const tally = createTally()
    const write = tally.counted('writes', (value: number) => value * 2)
    const remove = tally.counted('deletes', () => 'gone')
    expect(write(4)).toBe(8)
    expect(write(5)).toBe(10)
    expect(remove()).toBe('gone')
    expect(tally.usage).toEqual({ reads: 0, writes: 2, deletes: 1, listeners: 0 })
  })

  test('a query read costs one read per returned document and at least one for an empty result', async () => {
    const tally = createTally()
    const read = tally.sized(async (size: number) => ({ size }))
    await read(0)
    await read(7)
    expect(tally.usage.reads).toBe(8)
  })

  test('batch and transaction methods count reads, writes and deletes, and chaining keeps counting', async () => {
    const tally = createTally()
    const target = {
      set() {
        return this
      },
      update() {
        return this
      },
      delete() {
        return this
      },
      get: async () => 'doc',
      commit: async () => 'committed',
    }
    const batch = tally.tracked(target)
    batch.set().update().delete()
    await batch.get()
    expect(await batch.commit()).toBe('committed')
    expect(tally.usage).toEqual({ reads: 1, writes: 2, deletes: 1, listeners: 0 })
  })

  test('a query listener pays for server changes only and pays one read for an empty first result', () => {
    const tally = createTally()
    const receive = vi.fn()
    const listener = tally.listening(receive) as (snapshot: unknown) => void
    listener(querySnapshot(4, { fromCache: true, hasPendingWrites: false }))
    listener(querySnapshot(0))
    listener(querySnapshot(3))
    listener(querySnapshot(2, { fromCache: false, hasPendingWrites: true }))
    expect(receive).toHaveBeenCalledTimes(4)
    expect(tally.usage).toEqual({ reads: 4, writes: 0, deletes: 0, listeners: 1 })
  })

  test('a document listener and an observer listener pay one read per server snapshot', () => {
    const tally = createTally()
    const next = vi.fn()
    const docListener = tally.listening(() => undefined) as (snapshot: unknown) => void
    const observer = tally.listening({ next }) as { next: (snapshot: unknown) => void }
    docListener({ metadata: server })
    docListener({ metadata: server })
    observer.next(querySnapshot(2))
    expect(next).toHaveBeenCalledTimes(1)
    expect(tally.usage).toEqual({ reads: 4, writes: 0, deletes: 0, listeners: 2 })
  })
})

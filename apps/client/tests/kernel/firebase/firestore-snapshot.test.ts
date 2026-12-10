import type * as FirestoreSdk from 'firebase/firestore'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { FirestoreAdapter } from '@/kernel/firebase/firestore.adapter.ts'

interface Snapshot {
  metadata: { fromCache: boolean; hasPendingWrites: boolean }
  data(): unknown
  docs: { id: string; ref: { path: string }; data(): unknown }[]
}

const listener = vi.hoisted<{
  receive(snapshot: Snapshot): void
  fail(error: Error): void
  stop: ReturnType<typeof vi.fn>
  options: unknown
}>(() => ({
  receive: () => {},
  fail: () => {},
  stop: vi.fn(),
  options: undefined,
}))

vi.mock('firebase/firestore', async (original) => ({
  ...(await original<typeof FirestoreSdk>()),
  collection: (_firestore: unknown, ...segments: string[]) => ({ path: segments.join('/') }),
  doc: (collection: { path: string }, id: string) => ({ path: `${collection.path}/${id}` }),
  query: (collection: unknown) => collection,
  onSnapshot: (
    _target: unknown,
    options: unknown,
    receive: (snapshot: Snapshot) => void,
    fail: (error: Error) => void,
  ) => {
    listener.options = options
    listener.receive = receive
    listener.fail = fail
    return listener.stop
  },
}))

const adapter = new FirestoreAdapter({} as FirestoreSdk.Firestore, {
  player: () => ({ uid: 'alice', displayName: 'Alice', avatar: { presetId: 'default' } }),
  now: () => 1,
})

const snapshot = (
  readAt: number | null,
  metadata = { fromCache: false, hasPendingWrites: false },
): Snapshot => {
  const data = () => (readAt === null ? undefined : { readCursors: { general: readAt } })
  return {
    metadata,
    data,
    docs: readAt === null ? [] : [{ id: 'alice', ref: { path: 'userState/alice' }, data }],
  }
}

describe('Firestore subscriptions', () => {
  beforeEach(() => vi.clearAllMocks())

  test('a stale or absent cached document cannot initialize account state', () => {
    const receive = vi.fn()
    const fail = vi.fn()
    const stop = adapter.watchDoc({ collection: 'userState', id: 'alice' }, receive, fail)
    expect(listener.options).toEqual({ includeMetadataChanges: true })
    listener.receive(snapshot(null, { fromCache: true, hasPendingWrites: false }))
    listener.receive(snapshot(99, { fromCache: true, hasPendingWrites: false }))
    listener.receive(snapshot(100, { fromCache: false, hasPendingWrites: true }))
    expect(receive).not.toHaveBeenCalled()
    listener.receive(snapshot(2))
    expect(receive).toHaveBeenCalledExactlyOnceWith({ readCursors: { general: 2 } })
    const error = new Error('Permission denied')
    listener.fail(error)
    expect(fail).toHaveBeenCalledWith(error)
    stop()
    expect(listener.stop).toHaveBeenCalledOnce()
  })

  test('a confirmed missing document arrives after an old cached document', () => {
    const receive = vi.fn()
    adapter.watchDoc({ collection: 'userState', id: 'alice' }, receive, vi.fn())
    listener.receive(snapshot(99, { fromCache: true, hasPendingWrites: false }))
    listener.receive(snapshot(null))
    expect(receive).toHaveBeenCalledExactlyOnceWith(null)
  })

  test('queries wait for confirmation and resume after cached or pending changes', () => {
    const receive = vi.fn()
    adapter.watchQuery({ collection: 'userState' }, receive, vi.fn())
    expect(listener.options).toEqual({ includeMetadataChanges: true })
    listener.receive(snapshot(null, { fromCache: true, hasPendingWrites: false }))
    listener.receive(snapshot(99, { fromCache: true, hasPendingWrites: false }))
    listener.receive(snapshot(100, { fromCache: false, hasPendingWrites: true }))
    expect(receive).not.toHaveBeenCalled()
    listener.receive(snapshot(2))
    expect(receive).toHaveBeenLastCalledWith([
      { id: 'alice', data: { readCursors: { general: 2 } } },
    ])
    listener.receive(snapshot(3, { fromCache: true, hasPendingWrites: false }))
    listener.receive(snapshot(4, { fromCache: false, hasPendingWrites: true }))
    expect(receive).toHaveBeenCalledOnce()
    listener.receive(snapshot(4))
    expect(receive).toHaveBeenLastCalledWith([
      { id: 'alice', data: { readCursors: { general: 4 } } },
    ])
  })
})

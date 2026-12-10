import { vi } from 'vitest'
import {
  SERVER_TIME,
  type DataPort,
  type DataTransaction,
  type DocRef,
} from '@/kernel/ports/data.port.ts'

interface StoredDoc {
  revision: number
  [field: string]: unknown
}

type Listener = (doc: StoredDoc | null) => void

const pathOf = (ref: DocRef): string =>
  'parentId' in ref
    ? `gameRooms/${ref.parentId}/${ref.collection}/${ref.id}`
    : `${ref.collection}/${ref.id}`

const denied = (): Error =>
  Object.assign(new Error('permission-denied'), { code: 'permission-denied' })

const stamp = (value: object, at: number): StoredDoc => {
  const entries = Object.entries(value).map(([key, item]) => [
    key,
    item === SERVER_TIME ? at : item,
  ])
  return structuredClone(Object.fromEntries(entries)) as StoredDoc
}

const createRoomStore = () => {
  const docs = new Map<string, StoredDoc>()
  const listeners = new Map<string, Set<Listener>>()
  const reads: string[] = []
  const commits: string[][] = []
  const beforeCommit: (() => void)[] = []
  let clock = 1_000

  const notify = (path: string) =>
    listeners.get(path)?.forEach((listener) => listener(structuredClone(docs.get(path) ?? null)))

  const write = (path: string, value: object) => {
    const current = docs.get(path)
    const next = stamp(value, (clock += 1))
    if (next.revision !== (current?.revision ?? 0) + 1) {
      throw denied()
    }
    docs.set(path, next)
  }

  const transact = vi.fn(
    async <TResult>(run: (transaction: DataTransaction) => Promise<TResult>): Promise<TResult> => {
      const writes = new Map<string, object>()
      const transaction = {
        get: async (ref: DocRef) => {
          if (writes.size > 0) throw new Error('A transaction must read before it writes')
          const path = pathOf(ref)
          reads.push(path)
          return structuredClone(docs.get(path) ?? null)
        },
        set: (ref: DocRef, value: object) => {
          writes.set(pathOf(ref), value)
        },
        merge: () => {
          throw new Error('merge is not used by rooms')
        },
      } as unknown as DataTransaction
      const result = await run(transaction)
      beforeCommit.splice(0).forEach((hook) => hook())
      if (writes.size > 0) {
        const snapshot = new Map(docs)
        try {
          writes.forEach((value, path) => write(path, value))
        } catch (error) {
          docs.clear()
          snapshot.forEach((value, path) => docs.set(path, value))
          throw error
        }
        commits.push([...writes.keys()])
        writes.forEach((_, path) => notify(path))
      }
      return result
    },
  )

  const watchDoc = vi.fn((ref: DocRef, receive: Listener) => {
    const path = pathOf(ref)
    const set = listeners.get(path) ?? new Set<Listener>()
    listeners.set(path, set)
    set.add(receive)
    receive(structuredClone(docs.get(path) ?? null))
    return () => set.delete(receive)
  })

  const data = { transact, watchDoc } as unknown as DataPort

  return {
    data,
    docs,
    reads,
    commits,
    transact,
    seed: (path: string, value: StoredDoc) => {
      docs.set(path, structuredClone(value))
      notify(path)
    },
    onceBeforeCommit: (hook: () => void) => beforeCommit.push(hook),
  }
}

export { createRoomStore }

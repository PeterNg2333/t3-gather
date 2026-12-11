import type { DataPort, Dispose } from '@/kernel/sdk.ts'
import { UpdateLogReadSchema } from '@/shared/data/conversation.dto.ts'

interface ReadMarkerStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

interface ReadMarker {
  releaseId: string
  revision: number
}

const updateLogKey = (uid: string): string => `gather:update-log:v2:${uid}`
const legacyUpdateLogKey = (uid: string): string => `gather:update-log:${uid}`
const pendingKey = (uid: string): string => `gather:update-log-pending:${uid}`

const newestMarker = (...markers: (ReadMarker | null | undefined)[]): ReadMarker | null => {
  let newest: ReadMarker | null = null
  for (const marker of markers)
    if (marker && (!newest || marker.revision > newest.revision)) newest = marker
  return newest
}

class UpdateLogService {
  private readonly readInSession = new Map<string, ReadMarker>()
  private readonly pendingSaves = new WeakMap<DataPort, Map<string, Promise<void>>>()
  private readonly pendingReceipts = new Map<string, ReadMarker | null>()
  private readonly connections = new Set<{ data: DataPort; uid: string; flush(): void }>()

  constructor(private readonly storage: ReadMarkerStorage) {}

  private storedMarker(key: string, legacy = false): ReadMarker | null {
    try {
      const value = this.storage.getItem(key)
      if (!value) return null
      try {
        const parsed = UpdateLogReadSchema.safeParse(JSON.parse(value))
        return parsed.success ? parsed.data : null
      } catch {
        return legacy ? { releaseId: value, revision: 0 } : null
      }
    } catch {
      return null
    }
  }

  private pendingReceipt(uid: string): ReadMarker | null {
    const marker = newestMarker(this.pendingReceipts.get(uid), this.storedMarker(pendingKey(uid)))
    this.pendingReceipts.set(uid, marker)
    return marker
  }

  private storePending(uid: string, marker: ReadMarker | null): void {
    const next = marker ? newestMarker(this.pendingReceipt(uid), marker) : null
    this.pendingReceipts.set(uid, next)
    try {
      this.storage.setItem(pendingKey(uid), JSON.stringify(next))
    } catch {
      return
    }
  }

  private clearPending(uid: string, revision: number): void {
    if ((this.pendingReceipt(uid)?.revision ?? -1) <= revision) this.storePending(uid, null)
  }

  private readMarker(uid: string): ReadMarker | null {
    const marker = newestMarker(
      this.readInSession.get(uid),
      this.storedMarker(updateLogKey(uid)),
      this.storedMarker(legacyUpdateLogKey(uid), true),
      this.pendingReceipt(uid),
    )
    if (marker) this.readInSession.set(uid, marker)
    return marker
  }

  markRead(uid: string, releaseId: string, revision: number): void {
    if ((this.readMarker(uid)?.revision ?? 0) > revision) return
    const marker = { releaseId, revision }
    this.readInSession.set(uid, marker)
    try {
      this.storage.setItem(updateLogKey(uid), JSON.stringify(marker))
    } catch {
      return
    }
  }

  saveRead(data: DataPort, uid: string, releaseId: string, revision: number): Promise<void> {
    const saves = this.pendingSaves.get(data) ?? new Map<string, Promise<void>>()
    this.pendingSaves.set(data, saves)
    const key = JSON.stringify([uid, releaseId, revision])
    const pending = saves.get(key)
    if (pending) return pending
    const save = (async () => {
      const ref = { collection: 'userState', id: uid } as const
      const next = UpdateLogReadSchema.parse({ releaseId, revision })
      const marker = await data.transact(async (transaction) => {
        const state = await transaction.get(ref)
        if (state?.updateLogRead && state.updateLogRead.revision >= revision)
          return state.updateLogRead
        if (state) transaction.merge(ref, { updateLogRead: next })
        else transaction.set(ref, { readCursors: {}, updateLogRead: next })
        return next
      })
      this.markRead(uid, marker.releaseId, marker.revision)
      this.clearPending(uid, marker.revision)
    })().finally(() => saves.delete(key))
    saves.set(key, save)
    return save
  }

  isUnread(uid: string, releaseId: string, revision: number): boolean {
    const marker = this.readMarker(uid)
    return !marker || (marker.releaseId !== releaseId && marker.revision < revision)
  }

  acknowledge(data: DataPort, uid: string, releaseId: string, revision: number): void {
    if ((this.readMarker(uid)?.revision ?? -1) >= revision && !this.pendingReceipt(uid)) return
    this.markRead(uid, releaseId, revision)
    if ((this.pendingReceipt(uid)?.revision ?? -1) <= revision)
      this.storePending(uid, { releaseId, revision })
    for (const connection of this.connections)
      if (connection.data === data && connection.uid === uid) connection.flush()
  }

  watch(data: DataPort, uid: string, receive: () => void, fail: (error: Error) => void): Dispose {
    let disposed = false
    let running = false
    let attempts = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const flush = () => {
      if (disposed || running || timer) return
      const marker = this.pendingReceipt(uid)
      if (!marker) return
      running = true
      void this.saveRead(data, uid, marker.releaseId, marker.revision)
        .then(() => {
          attempts = 0
        })
        .catch(() => {
          const delay = [1_000, 4_000, 15_000][attempts++]
          if (disposed || delay === undefined) return
          timer = setTimeout(() => {
            timer = undefined
            flush()
          }, delay)
        })
        .finally(() => {
          running = false
          if (!disposed && !timer && attempts === 0) flush()
        })
    }
    const reconnect = () => {
      attempts = 0
      clearTimeout(timer)
      timer = undefined
      flush()
    }
    const connection = { data, uid, flush: reconnect }
    this.connections.add(connection)
    if (typeof window !== 'undefined') window.addEventListener('online', reconnect)
    const stop = data.watchDoc(
      { collection: 'userState', id: uid },
      (state) => {
        if (state?.updateLogRead) {
          const { releaseId, revision } = state.updateLogRead
          this.markRead(uid, releaseId, revision)
          this.clearPending(uid, revision)
        }
        reconnect()
        receive()
      },
      fail,
    )
    flush()
    return () => {
      disposed = true
      clearTimeout(timer)
      this.connections.delete(connection)
      if (typeof window !== 'undefined') window.removeEventListener('online', reconnect)
      stop()
    }
  }
}

const createUpdateLogService = (storage: ReadMarkerStorage) => new UpdateLogService(storage)

export { createUpdateLogService, updateLogKey }
export type { ReadMarkerStorage }

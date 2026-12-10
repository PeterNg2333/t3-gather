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

const updateLogKey = (uid: string): string => `gather:update-log:${uid}`

const createUpdateLogService = (storage: ReadMarkerStorage) => {
  const readInSession = new Map<string, ReadMarker>()
  const pendingSaves = new WeakMap<DataPort, Map<string, Promise<void>>>()
  const readMarker = (uid: string): ReadMarker | null => {
    const cached = readInSession.get(uid)
    if (cached) return cached
    try {
      const value = storage.getItem(updateLogKey(uid))
      if (!value) return null
      try {
        const parsed = UpdateLogReadSchema.safeParse(JSON.parse(value))
        return parsed.success ? parsed.data : null
      } catch {
        return { releaseId: value, revision: 0 }
      }
    } catch {
      return null
    }
  }
  const markRead = (uid: string, releaseId: string, revision: number): void => {
    if ((readMarker(uid)?.revision ?? 0) > revision) return
    const marker = { releaseId, revision }
    readInSession.set(uid, marker)
    try {
      storage.setItem(updateLogKey(uid), JSON.stringify(marker))
    } catch {
      return
    }
  }
  return {
    isUnread(uid: string, releaseId: string, revision: number): boolean {
      const marker = readMarker(uid)
      return !marker || (marker.releaseId !== releaseId && marker.revision < revision)
    },
    markRead,
    watch(data: DataPort, uid: string, receive: () => void, fail: (error: Error) => void): Dispose {
      return data.watchDoc(
        { collection: 'userState', id: uid },
        (state) => {
          if (state?.updateLogRead) {
            const { releaseId, revision } = state.updateLogRead
            markRead(uid, releaseId, revision)
          }
          receive()
        },
        fail,
      )
    },
    saveRead(data: DataPort, uid: string, releaseId: string, revision: number): Promise<void> {
      const saves = pendingSaves.get(data) ?? new Map<string, Promise<void>>()
      pendingSaves.set(data, saves)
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
        markRead(uid, marker.releaseId, marker.revision)
      })().finally(() => saves.delete(key))
      saves.set(key, save)
      return save
    },
  }
}

export { createUpdateLogService, updateLogKey }
export type { ReadMarkerStorage }

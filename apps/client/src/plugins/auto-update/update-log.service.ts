interface ReadMarkerStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

const updateLogKey = (uid: string): string => `gather:update-log:${uid}`

const createUpdateLogService = (storage: ReadMarkerStorage) => {
  const readInSession = new Map<string, string>()
  return {
    isUnread(uid: string, releaseId: string): boolean {
      if (readInSession.get(uid) === releaseId) return false
      try {
        return storage.getItem(updateLogKey(uid)) !== releaseId
      } catch {
        return true
      }
    },
    markRead(uid: string, releaseId: string): void {
      readInSession.set(uid, releaseId)
      try {
        storage.setItem(updateLogKey(uid), releaseId)
      } catch {
        return
      }
    },
  }
}

export { createUpdateLogService, updateLogKey }
export type { ReadMarkerStorage }

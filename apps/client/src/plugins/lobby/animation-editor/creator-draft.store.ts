import type { CreatorDraftData } from './creator-draft.helper.ts'

interface SavedCreatorDraft {
  uid: string
  revision: number
  savedAt: number
  data: unknown
}

const DATABASE_NAME = 't3-gather-creator'
const STORE_NAME = 'drafts'

const openDraftDatabase = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Local draft storage is unavailable in this browser.'))
      return
    }
    const request = indexedDB.open(DATABASE_NAME, 1)
    let blocked = false
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME))
        request.result.createObjectStore(STORE_NAME, { keyPath: 'uid' })
    }
    request.onsuccess = () => {
      if (blocked) {
        request.result.close()
        return
      }
      request.result.onversionchange = () => request.result.close()
      resolve(request.result)
    }
    request.onerror = () => reject(new Error('Could not open local draft storage.'))
    request.onblocked = () => {
      blocked = true
      reject(new Error('Close other tabs using local drafts and retry.'))
    }
  })

const isSavedDraft = (value: unknown): value is SavedCreatorDraft => {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.uid === 'string' &&
    Number.isInteger(record.revision) &&
    Number(record.revision) >= 1 &&
    Number.isFinite(record.savedAt) &&
    'data' in record
  )
}

const loadCreatorDraft = async (uid: string): Promise<SavedCreatorDraft | null> => {
  const database = await openDraftDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly')
    const request = transaction.objectStore(STORE_NAME).get(uid)
    let result: SavedCreatorDraft | null = null
    request.onsuccess = () => {
      if (request.result !== undefined) {
        if (!isSavedDraft(request.result) || request.result.uid !== uid) {
          result = { uid, revision: 0, savedAt: 0, data: null }
          return
        }
        result = request.result
      }
    }
    transaction.oncomplete = () => {
      database.close()
      resolve(result)
    }
    transaction.onerror = () => {
      database.close()
      reject(new Error('Could not read the local draft.'))
    }
    transaction.onabort = () => {
      database.close()
      reject(new Error('Could not read the local draft.'))
    }
  })
}

const changeCreatorDraft = async (
  uid: string,
  expectedRevision: number,
  data: CreatorDraftData | null,
): Promise<SavedCreatorDraft | null> => {
  const database = await openDraftDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    const store = transaction.objectStore(STORE_NAME)
    const request = store.get(uid)
    let updated: SavedCreatorDraft | null = null
    let conflict = false
    let invalid = false
    request.onsuccess = () => {
      const current = request.result
      if (current !== undefined && (!isSavedDraft(current) || current.uid !== uid)) {
        if (data === null && expectedRevision === 0) {
          store.delete(uid)
          return
        }
        invalid = true
        transaction.abort()
        return
      }
      const revision = isSavedDraft(current) && current.uid === uid ? current.revision : 0
      if (revision !== expectedRevision) {
        conflict = true
        transaction.abort()
        return
      }
      if (data) {
        updated = { uid, revision: revision + 1, savedAt: Date.now(), data }
        store.put(updated)
      } else {
        store.delete(uid)
      }
    }
    transaction.oncomplete = () => {
      database.close()
      resolve(updated)
    }
    transaction.onerror = () => {
      database.close()
      reject(new Error('Could not write the local draft.'))
    }
    transaction.onabort = () => {
      database.close()
      reject(
        new Error(
          conflict
            ? 'This draft changed in another tab. Reopen the wizard before saving.'
            : invalid
              ? 'The saved draft is invalid. Delete it before saving a new draft.'
              : 'Could not write the local draft.',
        ),
      )
    }
  })
}

export { changeCreatorDraft, loadCreatorDraft, type SavedCreatorDraft }

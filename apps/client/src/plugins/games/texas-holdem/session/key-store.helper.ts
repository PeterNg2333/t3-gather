import { KEY_STORAGE_PREFIX } from '@/plugins/games/texas-holdem/model/constants.ts'
import {
  createKey,
  keyFromText,
  keyToText,
  type RandomBytes,
} from '@/plugins/games/texas-holdem/model/deck-lock.helper.ts'

interface KeyStore {
  get(tableId: string, handNo: number): bigint | null
  ensure(tableId: string, handNo: number): bigint
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

const KEPT_HANDS = 3

const browserStorage = (): StorageLike | null => {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

const attempt = (task: () => void) => {
  try {
    task()
    return true
  } catch {
    return false
  }
}

const createKeyStore = (random: RandomBytes, storage: StorageLike | null): KeyStore => {
  const memory = new Map<string, bigint>()
  const id = (tableId: string, handNo: number) => `${KEY_STORAGE_PREFIX}${tableId}:${handNo}`
  const prune = (tableId: string, handNo: number) => {
    if (!storage) return
    const prefix = `${KEY_STORAGE_PREFIX}${tableId}:`
    attempt(() => {
      for (let index = storage.length - 1; index >= 0; index -= 1) {
        const name = storage.key(index)
        if (name?.startsWith(prefix) && Number(name.slice(prefix.length)) < handNo - KEPT_HANDS) {
          storage.removeItem(name)
        }
      }
    })
  }
  const get = (tableId: string, handNo: number) => {
    const name = id(tableId, handNo)
    const cached = memory.get(name)
    if (cached) return cached
    try {
      const text = storage?.getItem(name)
      const key = text ? keyFromText(text) : null
      if (key) memory.set(name, key)
      return key
    } catch {
      return null
    }
  }
  const ensure = (tableId: string, handNo: number) => {
    const existing = get(tableId, handNo)
    if (existing) return existing
    const key = createKey(random)
    const name = id(tableId, handNo)
    memory.set(name, key)
    attempt(() => storage?.setItem(name, keyToText(key)))
    prune(tableId, handNo)
    return key
  }
  return { get, ensure }
}

export { browserStorage, createKeyStore }
export type { KeyStore, StorageLike }

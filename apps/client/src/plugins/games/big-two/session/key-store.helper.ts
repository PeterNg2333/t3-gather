import { KEY_STORAGE_PREFIX } from '@/plugins/games/big-two/model/constants.ts'
import {
  createKey,
  keyFromText,
  keyToText,
  type RandomBytes,
} from '@/plugins/games/big-two/model/deck-lock.helper.ts'

interface KeyStore {
  get(tableId: string, gameNo: number): bigint | null
  ensure(tableId: string, gameNo: number): bigint
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

const KEPT_GAMES = 3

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
  const id = (tableId: string, gameNo: number) => `${KEY_STORAGE_PREFIX}${tableId}:${gameNo}`
  const prune = (tableId: string, gameNo: number) => {
    if (!storage) return
    const prefix = `${KEY_STORAGE_PREFIX}${tableId}:`
    attempt(() => {
      for (let index = storage.length - 1; index >= 0; index -= 1) {
        const name = storage.key(index)
        if (name?.startsWith(prefix) && Number(name.slice(prefix.length)) < gameNo - KEPT_GAMES) {
          storage.removeItem(name)
        }
      }
    })
  }
  const get = (tableId: string, gameNo: number) => {
    const name = id(tableId, gameNo)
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
  const ensure = (tableId: string, gameNo: number) => {
    const existing = get(tableId, gameNo)
    if (existing) return existing
    const key = createKey(random)
    const name = id(tableId, gameNo)
    memory.set(name, key)
    attempt(() => storage?.setItem(name, keyToText(key)))
    prune(tableId, gameNo)
    return key
  }
  return { get, ensure }
}

export { browserStorage, createKeyStore }
export type { KeyStore, StorageLike }

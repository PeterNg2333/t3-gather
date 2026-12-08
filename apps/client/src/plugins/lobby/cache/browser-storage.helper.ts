import { createJSONStorage, type StateStorage } from 'zustand/middleware'

const browserStorage: StateStorage = {
  getItem: (name) => {
    try {
      return globalThis.localStorage?.getItem(name) ?? null
    } catch {
      return null
    }
  },
  setItem: (name, value) => {
    try {
      globalThis.localStorage?.setItem(name, value)
    } catch {
      return
    }
  },
  removeItem: (name) => {
    try {
      globalThis.localStorage?.removeItem(name)
    } catch {
      return
    }
  },
}

const fxStorage = <TState>() => createJSONStorage<TState>(() => browserStorage)

export { browserStorage, fxStorage }

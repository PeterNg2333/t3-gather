import { createStore } from 'zustand/vanilla'

interface UpdateOptions {
  currentId: string
  readVersion(): Promise<unknown>
}

const createUpdateService = ({ currentId, readVersion }: UpdateOptions) => {
  const store = createStore<string | null>()(() => null)
  let disposed = false
  let checking = false
  return {
    get: store.getState,
    subscribe: (listener: () => void) => store.subscribe(listener),
    async check(): Promise<void> {
      if (disposed || checking) return
      checking = true
      try {
        const version = await readVersion()
        const id = (version as { id?: unknown } | null)?.id
        if (
          !disposed &&
          typeof id === 'string' &&
          /^[a-zA-Z0-9_.-]{1,160}$/.test(id) &&
          id !== currentId
        ) {
          store.setState(id, true)
        }
      } catch {
        return
      } finally {
        checking = false
      }
    },
    dispose(): void {
      disposed = true
    },
  }
}

export { createUpdateService }

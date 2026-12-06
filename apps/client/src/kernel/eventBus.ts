/*
 * Typed publish/subscribe, so plugins talk without importing each other.
 * The kernel uses one bus for KernelEvents; each scene game gets its own bus
 * as the channel to its React overlay (D18).
 */

type Handler<P> = (payload: P) => void

interface EventBus<E> {
  /** Calls every handler for `type` now, in subscription order. */
  emit<K extends keyof E>(type: K, payload: E[K]): void
  /** The returned unsubscribe function is safe to call twice. */
  on<K extends keyof E>(type: K, handler: Handler<E[K]>): () => void
  clear(): void
}

const createEventBus = <E>(): EventBus<E> => {
  const handlers = new Map<keyof E, Set<Handler<never>>>()

  return {
    emit(type, payload) {
      // Copy first: handlers that subscribe or unsubscribe during dispatch
      // neither skip nor repeat anyone in this round.
      for (const handler of [...(handlers.get(type) ?? [])] as Handler<typeof payload>[]) {
        try {
          handler(payload)
        } catch (error) {
          console.error(`[eventBus] a "${String(type)}" handler failed`, error)
        }
      }
    },
    on(type, handler) {
      const set = handlers.get(type) ?? new Set()
      handlers.set(type, set)
      set.add(handler as Handler<never>)
      return () => {
        set.delete(handler as Handler<never>)
      }
    },
    clear() {
      handlers.clear()
    },
  }
}

export { createEventBus }
export type { EventBus }

import type { Dispose } from '@/shared/types.ts'
import type { EventBusContract, EventHandler } from './types.ts'

class EventBus<TEvents> implements EventBusContract<TEvents> {
  private readonly listeners = new Map<keyof TEvents, Set<EventHandler<unknown>>>()

  emit<TKey extends keyof TEvents>(eventType: TKey, payload: TEvents[TKey]): void {
    const registeredListeners = this.listeners.get(eventType)
    if (!registeredListeners || registeredListeners.size === 0) {
      return
    }

    const listenerSnapshot = Array.from(registeredListeners) as EventHandler<TEvents[TKey]>[]
    for (const listener of listenerSnapshot) {
      try {
        listener(payload)
      } catch (error) {
        console.error(`[eventBus] a "${String(eventType)}" handler failed`, error)
      }
    }
  }

  on<TKey extends keyof TEvents>(eventType: TKey, handler: EventHandler<TEvents[TKey]>): Dispose {
    let eventListeners = this.listeners.get(eventType)
    if (!eventListeners) {
      eventListeners = new Set<EventHandler<unknown>>()
      this.listeners.set(eventType, eventListeners)
    }

    const storedHandler = handler as EventHandler<unknown>
    eventListeners.add(storedHandler)

    return () => {
      eventListeners.delete(storedHandler)
    }
  }

  clear(): void {
    this.listeners.clear()
  }
}

export { EventBus }

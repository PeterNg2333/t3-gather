import { KERNEL_HOST_CONFIG } from '@/kernel/constants.ts'
import type {
  EventBusContract,
  FeatureHostTarget,
  FeaturePlugin,
  HostApi,
  KernelContext,
  KernelEventsApi,
  KernelServices,
  ScopedSlotsApi,
} from '@/kernel/types.ts'
import type { Dispose, KernelEvents } from '@/shared/types.ts'

class FeatureScope {
  readonly pluginId: string
  private readonly events: EventBusContract<KernelEvents>
  private readonly host: FeatureHostTarget
  private readonly services: KernelServices
  private readonly trackedDisposers: Dispose[] = []
  private teardownCallback: Dispose | undefined

  constructor(
    pluginId: string,
    events: EventBusContract<KernelEvents>,
    host: FeatureHostTarget,
    services: KernelServices,
  ) {
    this.pluginId = pluginId
    this.events = events
    this.host = host
    this.services = services
  }

  start(plugin: FeaturePlugin): void {
    const context = this.createContext()

    try {
      this.teardownCallback = plugin.setup(context)
    } catch (error) {
      this.releaseTrackedResources()
      throw error
    }
  }

  dispose(): void {
    if (this.teardownCallback !== undefined) {
      try {
        this.teardownCallback()
      } catch (error) {
        console.error(`[pluginHost] teardown of "${this.pluginId}" failed`, error)
      }
      this.teardownCallback = undefined
    }

    this.releaseTrackedResources()
  }

  private createContext(): KernelContext {
    return {
      pluginId: this.pluginId,
      events: this.createScopedEvents(),
      slots: this.createScopedSlots(),
      host: this.createScopedHost(),
      session: this.services.session,
      team: this.services.team,
    }
  }

  private createScopedEvents(): KernelEventsApi {
    return {
      emit: (eventType, payload) => {
        if (KERNEL_HOST_CONFIG.ownedEvents.has(eventType)) {
          console.warn(`[pluginHost] "${this.pluginId}" may not emit "${eventType}"`)
          return
        }
        this.events.emit(eventType, payload)
      },
      on: (eventType, handler) => this.trackDisposer(this.events.on(eventType, handler)),
    }
  }

  private createScopedSlots(): ScopedSlotsApi {
    return {
      register: (slotName, entry) =>
        this.trackDisposer(this.host.registerSlot(this.pluginId, slotName, entry)),
    }
  }

  private createScopedHost(): HostApi {
    return {
      getState: () => this.host.getState(),
      getInitialState: () => this.host.getInitialState(),
      subscribe: (listener) => this.trackDisposer(this.host.subscribe(listener)),
      setSkin: (skinId) => this.host.setSkin(skinId),
      openModal: (entry) => this.host.openModal(entry),
      closeModal: () => this.host.closeModal(),
      toggleSidebar: (sidebarId) => this.host.toggleSidebar(sidebarId),
      launchGame: (gameId, roomId, playerId) => this.host.launchGame(gameId, roomId, playerId),
      exitGame: () => this.host.exitGame(),
      toast: (message, options) => this.host.toast(this.pluginId, message, options),
    }
  }

  private trackDisposer(disposer: Dispose): Dispose {
    this.trackedDisposers.push(disposer)
    return disposer
  }

  private releaseTrackedResources(): void {
    const disposersToRun = this.trackedDisposers.splice(0)
    for (const disposer of disposersToRun) {
      disposer()
    }
  }
}

export { FeatureScope }

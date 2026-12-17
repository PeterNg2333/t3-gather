import { createStore, type StoreApi } from 'zustand/vanilla'
import { KERNEL_HOST_CONFIG } from '@/kernel/constants.ts'
import type {
  AnyGamePlugin,
  EventBusContract,
  FailedPluginRecord,
  FeaturePlugin,
  KernelServices,
  ModalEntry,
  Plugin,
  PluginHostContract,
  PluginHostOptions,
  PluginHostState,
  SkinPlugin,
  SlotEntry,
  ToastOptions,
} from '@/kernel/types.ts'
import { validateManifest } from '@/shared/assets/manifest.dto.ts'
import { isPluginId } from '@/shared/helpers/index.ts'
import type { Dispose, KernelEvents, SlotName } from '@/shared/types.ts'
import { FeatureScope } from './feature.scope.ts'
import { SlotRegistry, createEmptySlotMap } from './slot.registry.ts'
import { ToastService } from './toast.service.ts'

interface CategorizedPlugins {
  skins: Record<string, SkinPlugin>
  games: Record<string, AnyGamePlugin>
  features: FeaturePlugin[]
  rejected: FailedPluginRecord[]
}

class PluginHost implements PluginHostContract {
  private readonly events: EventBusContract<KernelEvents>
  private readonly services: KernelServices
  private readonly store: StoreApi<PluginHostState>
  private readonly slotRegistry: SlotRegistry
  private readonly toastService: ToastService
  private readonly runningFeatures: FeatureScope[] = []
  private readonly now: () => number
  private readonly initialSkinId: string | null
  private hasBooted = false

  constructor(options: PluginHostOptions) {
    this.events = options.events
    this.services = { session: options.session, team: options.team }
    this.now = options.now ?? (() => Date.now())
    this.initialSkinId = options.initialSkinId ?? null
    this.store = createStore<PluginHostState>()(() => ({
      features: [],
      games: {},
      skins: {},
      failed: [],
      slots: createEmptySlotMap(),
      skinId: options.initialSkinId ?? KERNEL_HOST_CONFIG.defaultSkinId,
      sidebar: null,
      modal: null,
      activeGame: null,
    }))
    this.slotRegistry = new SlotRegistry(this.store)
    this.toastService = new ToastService(this.events)
  }

  readonly getState = (): PluginHostState => this.store.getState()

  readonly getInitialState = (): PluginHostState => this.store.getInitialState()

  readonly subscribe = (
    listener: (state: PluginHostState, previousState: PluginHostState) => void,
  ): Dispose => this.store.subscribe(listener)

  boot(plugins: readonly Plugin[]): void {
    if (this.hasBooted) {
      throw new Error('pluginHost: boot() may run only once')
    }
    this.hasBooted = true

    const { skins, games, features, rejected } = this.categorizeValidPlugins(plugins)
    if (rejected.length > 0) {
      this.recordFailures(rejected)
    }

    const skinId = this.resolveInitialSkinId(skins, this.initialSkinId)
    this.store.setState({ skins, games, skinId })

    for (const featurePlugin of features) {
      this.startFeature(featurePlugin)
    }
  }

  registerSlot(pluginId: string, slotName: SlotName, entry: SlotEntry): Dispose {
    return this.slotRegistry.register(pluginId, slotName, entry)
  }

  setSkin(skinId: string): void {
    const currentState = this.store.getState()
    if (!currentState.skins[skinId]) {
      console.warn(`[pluginHost] unknown skin "${skinId}"`)
      return
    }

    if (currentState.skinId === skinId) {
      return
    }

    this.store.setState({ skinId })
    this.events.emit('skin:changed', { skinId })
  }

  openModal(entry: ModalEntry): void {
    this.store.setState({ modal: entry })
  }

  closeModal(): void {
    this.store.setState({ modal: null })
  }

  toggleSidebar(sidebarId: string): void {
    this.store.setState((currentState) => ({
      sidebar: currentState.sidebar === sidebarId ? null : sidebarId,
    }))
  }

  launchGame(gameId: string, roomId: string, playerId?: string): void {
    if (!this.store.getState().games[gameId]) {
      throw new Error(`launchGame: unknown game "${gameId}"`)
    }

    if (!KERNEL_HOST_CONFIG.roomIdPattern.test(roomId)) {
      throw new Error(`launchGame: invalid room ID "${roomId}"`)
    }

    this.exitGame()
    this.store.setState({
      activeGame: playerId ? { gameId, roomId, playerId } : { gameId, roomId },
      sidebar: null,
    })
    this.events.emit('game:launch', { gameId, roomId })
  }

  exitGame(): void {
    const activeGame = this.store.getState().activeGame
    if (!activeGame) {
      return
    }

    this.store.setState({ activeGame: null })
    this.events.emit('game:exit', { gameId: activeGame.gameId })
  }

  toast(source: string, message: string, options?: ToastOptions): void {
    this.toastService.send(source, message, options)
  }

  dispose(): void {
    const scopesToDispose = this.runningFeatures.toReversed()
    this.runningFeatures.length = 0

    for (const featureScope of scopesToDispose) {
      featureScope.dispose()
    }

    this.slotRegistry.clearAll()
    this.store.setState({
      features: [],
      sidebar: null,
      modal: null,
    })
  }

  private categorizeValidPlugins(plugins: readonly Plugin[]): CategorizedPlugins {
    const seenIds = new Set<string>()
    const skins: Record<string, SkinPlugin> = {}
    const games: Record<string, AnyGamePlugin> = {}
    const features: FeaturePlugin[] = []
    const rejected: FailedPluginRecord[] = []

    for (const plugin of plugins) {
      const problems = this.validatePlugin(plugin, seenIds)
      seenIds.add(plugin.id)

      if (problems.length > 0) {
        rejected.push({ id: plugin.id, error: problems.join('; ') })
        continue
      }

      if (plugin.kind === 'skin') {
        if (this.isSkinActive(plugin)) {
          skins[plugin.id] = plugin
        }
      } else if (plugin.kind === 'game') {
        games[plugin.id] = plugin
      } else {
        features.push(plugin)
      }
    }

    return { skins, games, features, rejected }
  }

  private validatePlugin(plugin: Plugin, seenIds: ReadonlySet<string>): string[] {
    if (!isPluginId(plugin.id)) {
      return ['invalid plugin ID']
    }

    if (seenIds.has(plugin.id)) {
      return ['duplicate plugin ID']
    }

    if (plugin.kind === 'skin') {
      const problems = validateManifest(plugin.lobby.manifest)
      if (plugin.availableUntil !== undefined && Number.isNaN(Date.parse(plugin.availableUntil))) {
        problems.push('invalid availableUntil timestamp')
      }
      return problems
    }

    return []
  }

  private startFeature(featurePlugin: FeaturePlugin): void {
    const featureScope = new FeatureScope(featurePlugin.id, this.events, this, this.services)

    try {
      featureScope.start(featurePlugin)
      this.runningFeatures.push(featureScope)
      this.store.setState((currentState) => ({
        features: [...currentState.features, featurePlugin.id],
      }))
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error)
      this.recordFailures([{ id: featurePlugin.id, error: errorMessage }])
    }
  }

  private recordFailures(failures: readonly FailedPluginRecord[]): void {
    this.store.setState((currentState) => ({
      failed: [...currentState.failed, ...failures],
    }))
  }

  private isSkinActive(skin: SkinPlugin): boolean {
    if (!skin.availableUntil) {
      return true
    }
    return this.now() < Date.parse(skin.availableUntil)
  }

  private resolveInitialSkinId(
    registeredSkins: Readonly<Record<string, SkinPlugin>>,
    requestedSkinId: string | null,
  ): string {
    if (requestedSkinId && registeredSkins[requestedSkinId]) {
      return requestedSkinId
    }

    if (!requestedSkinId) {
      const seasonalDefault = Object.values(registeredSkins).find((skin) => skin.defaultWhileActive)
      if (seasonalDefault) {
        return seasonalDefault.id
      }
    }

    if (registeredSkins[KERNEL_HOST_CONFIG.defaultSkinId]) {
      return KERNEL_HOST_CONFIG.defaultSkinId
    }

    const firstRegisteredSkinId = Object.keys(registeredSkins)[0]
    return firstRegisteredSkinId ?? requestedSkinId ?? KERNEL_HOST_CONFIG.defaultSkinId
  }
}

export { PluginHost }

import { createStore } from 'zustand/vanilla'
import { validateManifest } from '@/shared/assets.ts'
import { clamp, isPluginId } from '@/shared/helpers.ts'
import type { KernelEvents, SlotName } from '@/shared/types.ts'
import type {
  FeaturePlugin,
  HostApi,
  KernelContext,
  Plugin,
  PluginHostState,
  RegisteredSlot,
  SkinPlugin,
  SlotEntry,
  ToastOptions,
} from './contracts.ts'
import type { EventBus } from './eventBus.ts'

const DEFAULT_SKIN_ID = 'default'
const ROOM_ID = /^[A-Za-z0-9-]{1,64}$/
const TOAST_MAX_LENGTH = 200
const TOAST_DEFAULT_MS = 4000
const TOAST_MIN_MS = 1000
const TOAST_MAX_MS = 10_000
const TOASTS_PER_WINDOW = 3
const TOAST_WINDOW_MS = 5000
const KERNEL_OWNED_EVENTS: readonly (keyof KernelEvents)[] = [
  'ui:toast',
  'skin:changed',
  'game:launch',
  'game:exit',
]

const emptySlots = (): Record<SlotName, RegisteredSlot[]> => ({
  stage: [],
  sidebar: [],
  topbar: [],
  modal: [],
})

interface PluginHostOptions {
  events: EventBus<KernelEvents>
  initialSkinId: string
}

interface PluginHost extends Omit<HostApi, 'toast'> {
  boot(plugins: readonly Plugin[]): void
  registerSlot(pluginId: string, slot: SlotName, entry: SlotEntry): () => void
  toast(source: string, message: string, options?: ToastOptions): void
  dispose(): void
}

const createPluginHost = ({ events, initialSkinId }: PluginHostOptions): PluginHost => {
  const { getState, setState, subscribe } = createStore<PluginHostState>()(() => ({
    features: [],
    games: {},
    skins: {},
    failed: [],
    slots: emptySlots(),
    skinId: initialSkinId,
    sidebar: null,
    modal: null,
    activeGame: null,
  }))
  const started: { id: string; teardown: () => void; cleanup: () => void }[] = []
  const toastTimes = new Map<string, number[]>()
  let booted = false

  const fail = (id: string, error: string) => {
    setState((s) => ({ failed: [...s.failed, { id, error }] }))
  }

  const registerSlot = (pluginId: string, slot: SlotName, entry: SlotEntry) => {
    const registered: RegisteredSlot = { ...entry, pluginId }
    setState((s) => {
      const others = s.slots[slot].filter((e) => e.pluginId !== pluginId || e.id !== entry.id)
      return {
        slots: { ...s.slots, [slot]: [...others, registered].sort((a, b) => a.order - b.order) },
      }
    })
    return () => {
      setState((s) => ({
        slots: { ...s.slots, [slot]: s.slots[slot].filter((e) => e !== registered) },
      }))
    }
  }

  const setSkin = (id: string) => {
    if (!getState().skins[id]) {
      console.warn(`[pluginHost] unknown skin "${id}"`)
      return
    }
    if (getState().skinId === id) return
    setState({ skinId: id })
    events.emit('skin:changed', { skinId: id })
  }

  const toast = (
    source: string,
    message: string,
    { tone = 'info', durationMs = TOAST_DEFAULT_MS }: ToastOptions = {},
  ) => {
    const now = Date.now()
    const recent = (toastTimes.get(source) ?? []).filter((time) => now - time < TOAST_WINDOW_MS)
    if (recent.length >= TOASTS_PER_WINDOW) {
      console.warn(`[pluginHost] dropped a toast from "${source}" (rate limit)`)
      return
    }
    toastTimes.set(source, [...recent, now])
    events.emit('ui:toast', {
      message:
        message.length > TOAST_MAX_LENGTH ? `${message.slice(0, TOAST_MAX_LENGTH - 1)}…` : message,
      tone,
      durationMs: clamp(durationMs, TOAST_MIN_MS, TOAST_MAX_MS),
      source,
    })
  }

  const exitGame = () => {
    const active = getState().activeGame
    if (!active) return
    setState({ activeGame: null })
    events.emit('game:exit', { gameId: active.gameId })
  }

  const launchGame = (gameId: string, roomId: string) => {
    if (!getState().games[gameId]) throw new Error(`launchGame: unknown game "${gameId}"`)
    if (!ROOM_ID.test(roomId)) throw new Error(`launchGame: invalid room ID "${roomId}"`)
    exitGame()
    setState({ activeGame: { gameId, roomId } })
    events.emit('game:launch', { gameId, roomId })
  }

  const openModal: HostApi['openModal'] = (entry) => setState({ modal: entry })
  const closeModal = () => setState({ modal: null })
  const toggleSidebar = (id: string) => setState((s) => ({ sidebar: s.sidebar === id ? null : id }))

  const startFeature = (plugin: FeaturePlugin) => {
    const cleanups: (() => void)[] = []
    const track = (off: () => void) => {
      cleanups.push(off)
      return off
    }
    const cleanup = () => cleanups.splice(0).forEach((off) => off())

    const ctx: KernelContext = {
      pluginId: plugin.id,
      events: {
        emit: (type, payload) => {
          if (KERNEL_OWNED_EVENTS.includes(type)) {
            console.warn(`[pluginHost] "${plugin.id}" may not emit "${type}"`)
            return
          }
          events.emit(type, payload)
        },
        on: (type, handler) => track(events.on(type, handler)),
      },
      slots: { register: (slot, entry) => track(registerSlot(plugin.id, slot, entry)) },
      host: {
        getState,
        subscribe,
        setSkin,
        openModal,
        closeModal,
        toggleSidebar,
        launchGame,
        exitGame,
        toast: (message, options) => toast(plugin.id, message, options),
      },
    }

    try {
      started.push({ id: plugin.id, teardown: plugin.setup(ctx), cleanup })
      setState((s) => ({ features: [...s.features, plugin.id] }))
    } catch (error) {
      cleanup()
      fail(plugin.id, error instanceof Error ? error.message : String(error))
    }
  }

  const boot = (plugins: readonly Plugin[]) => {
    if (booted) throw new Error('pluginHost: boot() may run only once')
    booted = true

    const seen = new Set<string>()
    const accepted = plugins.filter((plugin) => {
      let problems: string[] = []
      if (!isPluginId(plugin.id)) problems = ['invalid plugin ID']
      else if (seen.has(plugin.id)) problems = ['duplicate plugin ID']
      else if (plugin.kind === 'skin') problems = validateManifest(plugin.lobby.manifest)
      seen.add(plugin.id)
      if (problems.length > 0) fail(plugin.id, problems.join('; '))
      return problems.length === 0
    })

    const skins = Object.fromEntries(
      accepted.filter((p): p is SkinPlugin => p.kind === 'skin').map((p) => [p.id, p]),
    )
    const games = Object.fromEntries(
      accepted.filter((p) => p.kind === 'game').map((p) => [p.id, p]),
    )
    const cachedSkinId = getState().skinId
    const fallbackSkinId = skins[DEFAULT_SKIN_ID] ? DEFAULT_SKIN_ID : Object.keys(skins)[0]
    const skinId = skins[cachedSkinId] ? cachedSkinId : (fallbackSkinId ?? cachedSkinId)
    setState({ skins, games, skinId })

    accepted.filter((p): p is FeaturePlugin => p.kind === 'feature').forEach(startFeature)
  }

  const dispose = () => {
    for (const { id, teardown, cleanup } of started.splice(0).reverse()) {
      try {
        teardown()
      } catch (error) {
        console.error(`[pluginHost] teardown of "${id}" failed`, error)
      }
      cleanup()
    }
    setState({ features: [], slots: emptySlots(), sidebar: null, modal: null })
  }

  return {
    boot,
    dispose,
    registerSlot,
    toast,
    getState,
    subscribe,
    setSkin,
    openModal,
    closeModal,
    toggleSidebar,
    launchGame,
    exitGame,
  }
}

export { createPluginHost }
export type { PluginHost, PluginHostOptions }

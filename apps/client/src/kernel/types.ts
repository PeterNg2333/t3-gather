import type { ComponentType, LazyExoticComponent } from 'react'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'
import type {
  Dispose,
  KernelEvents,
  MountFn,
  Readable,
  SlotComponent,
  SlotName,
  ToastTone,
  Uid,
  User,
} from '@/shared/types.ts'

type NoChannel = Record<string, never>

type EventHandler<TPayload> = (payload: TPayload) => void

interface EventBusContract<TEvents> {
  emit<TKey extends keyof TEvents>(eventType: TKey, payload: TEvents[TKey]): void
  on<TKey extends keyof TEvents>(eventType: TKey, handler: EventHandler<TEvents[TKey]>): Dispose
  clear(): void
}

type KernelEventsApi = Pick<EventBusContract<KernelEvents>, 'emit' | 'on'>

type SlotEntry = { id: string; order: number } & ({ Component: SlotComponent } | { mount: MountFn })

type RegisteredSlot = SlotEntry & { pluginId: string }

interface ModalEntry {
  id: string
  title: string
  Component: SlotComponent
}

interface ToastOptions {
  tone?: ToastTone
  durationMs?: number
}

interface GameRoom<TState> {
  subscribe(receive: (state: TState | null) => void, fail: (error: Error) => void): Dispose
  transact(
    change: (state: TState | null, turn: { player: User; now: number }) => TState,
  ): Promise<void>
}

interface GameActions {
  exit(): void
  visit(uid: Uid): void
  invite(uid: Uid): Promise<void>
  chat(uid: Uid): void
  toast(message: string, options?: ToastOptions): void
}

type GameChannel<TChannel> = EventBusContract<TChannel>

interface GameLocation {
  gameId: string
  roomId: string
  playerId?: string
}

interface GameRuntimeContext<TChannel = NoChannel> {
  me: User
  teammates: Readable<readonly User[]>
  location: GameLocation
  now(): number
  openRoom<TState>(roomId: string): GameRoom<TState>
  events: KernelEventsApi
  actions: GameActions
  channel: GameChannel<TChannel>
}

interface GameModule<TChannel = NoChannel> {
  mount: MountFn<GameRuntimeContext<TChannel>>
}

interface GameOverlayProps<TChannel = NoChannel> {
  runtime: GameRuntimeContext<TChannel>
}

interface GameBase {
  kind: 'game'
  id: string
  name: string
  icon: string
  defaultRoomId: string
  visitLabel?: string
  supportsInvite?: boolean
  lobbyPortal?: { label: string }
}

type SceneGamePlugin<TChannel = NoChannel> = GameBase & {
  layout: 'scene'
  load(): Promise<GameModule<TChannel>>
  overlay?: LazyExoticComponent<ComponentType<GameOverlayProps<TChannel>>>
}

type PanelGamePlugin = GameBase & {
  layout: 'panel'
  View: LazyExoticComponent<ComponentType<GameRuntimeContext>>
}

type GamePlugin<TChannel = NoChannel> = SceneGamePlugin<TChannel> | PanelGamePlugin

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyGamePlugin = GamePlugin<any>

interface FailedPluginRecord {
  id: string
  error: string
}

interface ActiveGameSession {
  gameId: string
  roomId: string
}

interface PluginHostState {
  features: readonly string[]
  games: Readonly<Record<string, AnyGamePlugin>>
  skins: Readonly<Record<string, SkinPlugin>>
  failed: readonly FailedPluginRecord[]
  slots: Readonly<Record<SlotName, readonly RegisteredSlot[]>>
  skinId: string
  sidebar: string | null
  modal: ModalEntry | null
  activeGame: ActiveGameSession | null
}

interface HostApi {
  getState(): PluginHostState
  getInitialState(): PluginHostState
  subscribe(listener: (state: PluginHostState, previousState: PluginHostState) => void): Dispose
  setSkin(skinId: string): void
  openModal(entry: ModalEntry): void
  closeModal(): void
  toggleSidebar(sidebarId: string): void
  launchGame(gameId: string, roomId: string): void
  exitGame(): void
  toast(message: string, options?: ToastOptions): void
}

interface ScopedSlotsApi {
  register(slotName: SlotName, entry: SlotEntry): Dispose
}

interface KernelContext {
  pluginId: string
  events: KernelEventsApi
  slots: ScopedSlotsApi
  host: HostApi
}

interface FeaturePlugin {
  kind: 'feature'
  id: string
  setup(context: KernelContext): Dispose
}

interface SkinPlugin {
  kind: 'skin'
  id: string
  name: string
  tokens: Readonly<Record<string, string>>
  loadStyles?(): Promise<unknown>
  lobby: LobbyTheme
}

type Plugin = FeaturePlugin | SkinPlugin | AnyGamePlugin

interface PluginHostOptions {
  events: EventBusContract<KernelEvents>
  initialSkinId: string
}

interface FeatureHostTarget extends Omit<HostApi, 'toast'> {
  registerSlot(pluginId: string, slotName: SlotName, entry: SlotEntry): Dispose
  toast(source: string, message: string, options?: ToastOptions): void
}

interface PluginHostContract extends FeatureHostTarget {
  boot(plugins: readonly Plugin[]): void
  dispose(): void
}

export type {
  ActiveGameSession,
  AnyGamePlugin,
  EventBusContract,
  EventHandler,
  FailedPluginRecord,
  FeatureHostTarget,
  FeaturePlugin,
  GameActions,
  GameBase,
  GameChannel,
  GameLocation,
  GameModule,
  GameOverlayProps,
  GamePlugin,
  GameRoom,
  GameRuntimeContext,
  HostApi,
  KernelContext,
  KernelEventsApi,
  ModalEntry,
  NoChannel,
  PanelGamePlugin,
  Plugin,
  PluginHostContract,
  PluginHostOptions,
  PluginHostState,
  RegisteredSlot,
  SceneGamePlugin,
  ScopedSlotsApi,
  SkinPlugin,
  SlotEntry,
  ToastOptions,
}

import type { ComponentType, LazyExoticComponent } from 'react'
import type { LobbyTheme } from '@/shared/assets.ts'
import type {
  KernelEvents,
  MountFn,
  Readable,
  SlotComponent,
  SlotName,
  ToastTone,
  Uid,
  User,
} from '@/shared/types.ts'
import type { EventBus } from './eventBus.ts'

type NoChannel = Record<string, never>

type SlotEntry = { id: string; order: number } & ({ Component: SlotComponent } | { mount: MountFn })

interface ModalEntry {
  id: string
  title: string
  Component: SlotComponent
}

interface ToastOptions {
  tone?: ToastTone
  durationMs?: number
}

type KernelEventsApi = Pick<EventBus<KernelEvents>, 'emit' | 'on'>

interface GameRoom<T> {
  subscribe(receive: (state: T | null) => void, fail: (error: Error) => void): () => void
  transact(change: (state: T | null, turn: { player: User; now: number }) => T): Promise<void>
}

interface GameActions {
  exit(): void
  visit(uid: Uid): void
  invite(uid: Uid): Promise<void>
  chat(uid: Uid): void
  toast(message: string, options?: ToastOptions): void
}

type GameChannel<C> = EventBus<C>

interface GameRuntimeContext<C = NoChannel> {
  me: User
  teammates: Readable<readonly User[]>
  location: { gameId: string; roomId: string; playerId?: string }
  now(): number
  openRoom<T>(roomId: string): GameRoom<T>
  events: KernelEventsApi
  actions: GameActions
  channel: GameChannel<C>
}

interface GameModule<C = NoChannel> {
  mount: MountFn<GameRuntimeContext<C>>
}

interface GameOverlayProps<C = NoChannel> {
  runtime: GameRuntimeContext<C>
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

type GamePlugin<C = NoChannel> =
  | (GameBase & {
      layout: 'scene'
      load(): Promise<GameModule<C>>
      overlay?: LazyExoticComponent<ComponentType<GameOverlayProps<C>>>
    })
  | (GameBase & {
      layout: 'panel'
      View: LazyExoticComponent<ComponentType<GameRuntimeContext>>
    })

interface HostApi {
  getState(): PluginHostState
  subscribe(listener: (state: PluginHostState) => void): () => void
  setSkin(id: string): void
  openModal(entry: ModalEntry): void
  closeModal(): void
  toggleSidebar(id: string): void
  launchGame(gameId: string, roomId: string): void
  exitGame(): void
  toast(message: string, options?: ToastOptions): void
}

interface KernelContext {
  pluginId: string
  events: KernelEventsApi
  slots: { register(slot: SlotName, entry: SlotEntry): () => void }
  host: HostApi
}

interface FeaturePlugin {
  kind: 'feature'
  id: string
  setup(ctx: KernelContext): () => void
}

interface SkinPlugin {
  kind: 'skin'
  id: string
  name: string
  tokens: Readonly<Record<string, string>>
  loadStyles?(): Promise<unknown>
  lobby: LobbyTheme
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyGamePlugin = GamePlugin<any>

type Plugin = FeaturePlugin | SkinPlugin | AnyGamePlugin

type RegisteredSlot = SlotEntry & { pluginId: string }

interface PluginHostState {
  features: readonly string[]
  games: Readonly<Record<string, AnyGamePlugin>>
  skins: Readonly<Record<string, SkinPlugin>>
  failed: readonly { id: string; error: string }[]
  slots: Readonly<Record<SlotName, readonly RegisteredSlot[]>>
  skinId: string
  sidebar: string | null
  modal: ModalEntry | null
  activeGame: { gameId: string; roomId: string } | null
}

export type {
  AnyGamePlugin,
  FeaturePlugin,
  GameActions,
  GameChannel,
  GameModule,
  GameOverlayProps,
  GamePlugin,
  GameRoom,
  GameRuntimeContext,
  HostApi,
  KernelContext,
  KernelEventsApi,
  ModalEntry,
  Plugin,
  PluginHostState,
  RegisteredSlot,
  SkinPlugin,
  SlotEntry,
  ToastOptions,
}

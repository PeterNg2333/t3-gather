import type { ComponentType, LazyExoticComponent } from 'react'
import type { DataPort, GameRoom } from '@/kernel/ports/data.port.ts'
import type { LiveChannel, LiveChannelSpec } from '@/kernel/ports/live.port.ts'
import type { PeerOptions, PeerSession } from '@/kernel/ports/peer.port.ts'
import type { RelayChannel } from '@/kernel/ports/relay.port.ts'
import type { PartitionedRoom, RoomSpec } from '@/kernel/ports/room.port.ts'
import type { SessionPort } from '@/kernel/ports/session.port.ts'
import type { GameActivityAction, PresenceLocation } from '@/shared/data/presence.dto.ts'
import type { AvatarArt } from '@/shared/lobby/avatar-art.dto.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'
import type {
  AvatarSpec,
  Dispose,
  Facing,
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

interface Teammate extends User {
  online: boolean
  location: PresenceLocation | null
  isSelf: boolean
  t3Active?: boolean
}

interface EventBusContract<TEvents> {
  emit<TKey extends keyof TEvents>(eventType: TKey, payload: TEvents[TKey]): void
  on<TKey extends keyof TEvents>(eventType: TKey, handler: EventHandler<TEvents[TKey]>): Dispose
  clear(): void
}

type KernelEventsApi = Pick<EventBusContract<KernelEvents>, 'emit' | 'on'>

type SlotIcon = ComponentType<{ className?: string; size?: number }>

interface SlotMeta {
  label?: string
  icon?: SlotIcon
  badge?: Readable<number>
  showInDock?: boolean
}

type SlotEntry = { id: string; order: number } & SlotMeta &
  ({ Component: SlotComponent } | { mount: MountFn })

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

interface GameActions {
  activity(action: GameActivityAction, durationMs?: number): void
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
  data: DataPort
  teammates: Readable<readonly Teammate[]>
  readonly entryCount: Readable<number>
  location: GameLocation
  now(): number
  openRoom<TState>(roomId: string): GameRoom<TState>
  openRelay(channelId: string): RelayChannel | null
  openPeer(sessionId: string, options: PeerOptions): PeerSession | null
  openLive<TValue>(spec: LiveChannelSpec<TValue>): LiveChannel<TValue> | null
  avatarArt(spec: AvatarSpec, facing?: Facing): AvatarArt | null
  events: KernelEventsApi
  actions: GameActions
  channel: GameChannel<TChannel>
}

type GameArchetype =
  'turn-based' | 'persistent-social' | 'personal-space' | 'realtime-action' | 'spatial-world'

interface SyncManifest<TBoard = unknown, TPart = unknown> {
  archetype: GameArchetype
  room?: RoomSpec<TBoard, TPart>
}

type GameSync = SyncManifest | undefined

interface RoomHandle<TBoard, TPart> {
  readonly room: PartitionedRoom<TBoard, TPart>
}

type NoSyncHandles = Record<never, never>

type SyncHandles<TSync> = TSync extends { room: RoomSpec<infer TBoard, infer TPart> }
  ? RoomHandle<TBoard, TPart>
  : NoSyncHandles

type SyncedGameRuntime<TChannel = NoChannel, TSync extends GameSync = undefined> =
  SyncHandles<TSync> extends RoomHandle<infer TBoard, infer TPart>
    ? GameRuntimeContext<TChannel> & RoomHandle<TBoard, TPart>
    : GameRuntimeContext<TChannel>

type CreatedGameRuntime<TChannel = NoChannel> = GameRuntimeContext<TChannel> &
  Partial<RoomHandle<unknown, unknown>>

interface GameModule<TChannel = NoChannel, TSync extends GameSync = undefined> {
  mount: MountFn<SyncedGameRuntime<TChannel, TSync>>
}

interface GameOverlayProps<TChannel = NoChannel, TSync extends GameSync = undefined> {
  runtime: SyncedGameRuntime<TChannel, TSync>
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

type SceneGamePlugin<TChannel = NoChannel, TSync extends GameSync = undefined> = GameBase & {
  layout: 'scene'
  sync?: TSync
  load(): Promise<GameModule<TChannel, TSync>>
  overlay?: LazyExoticComponent<ComponentType<GameOverlayProps<TChannel, TSync>>>
}

type PanelGamePlugin<TSync extends GameSync = undefined> = GameBase & {
  layout: 'panel'
  sync?: TSync
  View: LazyExoticComponent<ComponentType<SyncedGameRuntime<NoChannel, TSync>>>
}

type GamePlugin<TChannel = NoChannel, TSync extends GameSync = undefined> =
  SceneGamePlugin<TChannel, TSync> | PanelGamePlugin<TSync>

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyGamePlugin = GamePlugin<any, any>

interface FailedPluginRecord {
  id: string
  error: string
}

interface ActiveGameSession {
  gameId: string
  roomId: string
  playerId?: string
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
  launchGame(gameId: string, roomId: string, playerId?: string): void
  exitGame(): void
  toast(message: string, options?: ToastOptions): void
}

interface ScopedSlotsApi {
  register(slotName: SlotName, entry: SlotEntry): Dispose
}

interface KernelServices {
  session: Readable<SessionPort | null>
  team: Readable<readonly Teammate[]>
}

interface KernelContext extends KernelServices {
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

interface PluginHostOptions extends KernelServices {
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
  CreatedGameRuntime,
  EventBusContract,
  EventHandler,
  FailedPluginRecord,
  FeatureHostTarget,
  FeaturePlugin,
  GameActions,
  GameArchetype,
  GameBase,
  GameChannel,
  GameLocation,
  GameModule,
  GameOverlayProps,
  GamePlugin,
  GameRuntimeContext,
  GameSync,
  HostApi,
  KernelContext,
  KernelEventsApi,
  KernelServices,
  ModalEntry,
  NoChannel,
  NoSyncHandles,
  PanelGamePlugin,
  Plugin,
  PluginHostContract,
  PluginHostOptions,
  PluginHostState,
  RegisteredSlot,
  RoomHandle,
  SceneGamePlugin,
  ScopedSlotsApi,
  SkinPlugin,
  SlotEntry,
  SlotIcon,
  SlotMeta,
  SyncHandles,
  SyncManifest,
  SyncedGameRuntime,
  Teammate,
  ToastOptions,
}

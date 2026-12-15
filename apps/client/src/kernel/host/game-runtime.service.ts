import { createGameActions } from './game-actions.service.ts'
import { createGameTokens } from './game-tokens.service.ts'
import { createGameTransports } from './game-transports.service.ts'
import { KERNEL_HOST_CONFIG } from '@/kernel/constants.ts'
import { EventBus } from '@/kernel/event-bus.ts'
import { GameResources } from '@/kernel/host/game-resources.service.ts'
import { createGameRooms } from '@/kernel/host/game-rooms.service.ts'
import { createTokenRegistry } from '@/kernel/host/token-registry.service.ts'
import type { ConnectPeer } from '@/kernel/host/peer-session.service.ts'
import type { SessionPort } from '@/kernel/ports/session.port.ts'
import type { RoomTokenContext } from '@/kernel/ports/room.port.ts'
import type {
  ActiveGameSession,
  CreatedGameRuntime,
  EventBusContract,
  GameRoomsPort,
  KernelServices,
  PluginHostContract,
  SyncManifest,
} from '@/kernel/types.ts'
import type { PresenceLocation } from '@/shared/data/presence.dto.ts'
import { resolveAvatarArt } from '@/shared/lobby/avatar-art.helper.ts'
import type { Dispose, KernelEvents } from '@/shared/types.ts'

interface GameRuntimeOptions extends KernelServices {
  host: PluginHostContract
  events: EventBusContract<KernelEvents>
  connectPeer?: ConnectPeer
}

const connectBrowserPeer: ConnectPeer = (config) => new RTCPeerConnection(config)

const LOBBY: PresenceLocation = { area: 'lobby' }
const entryKey = (uid: string, active: ActiveGameSession): string =>
  JSON.stringify([uid, active.gameId, active.roomId, active.playerId ?? uid])

class GameRuntimeService {
  private readonly options: GameRuntimeOptions
  private readonly stops: Dispose[]
  private readonly entryCounts = new Map<string, number>()
  private readonly entryListeners = new Map<string, Set<(count: number) => void>>()
  private readonly connectPeer: ConnectPeer
  private readonly runtimes = new Set<{
    active: ActiveGameSession
    session: SessionPort
    resources: GameResources
    clearChannel: Dispose
  }>()
  private disposed = false

  constructor(options: GameRuntimeOptions) {
    this.options = options
    this.connectPeer = options.connectPeer ?? connectBrowserPeer
    this.stops = [
      options.host.subscribe((state, previous) => {
        if (state.activeGame !== previous.activeGame) {
          this.closeRuntimes((runtime) => runtime.active !== state.activeGame)
          const session = options.session.get()
          if (session && state.activeGame) {
            const key = entryKey(session.me.uid, state.activeGame)
            const count = (this.entryCounts.get(key) ?? 0) + 1
            this.entryCounts.set(key, count)
            this.entryListeners.get(key)?.forEach((listener) => listener(count))
          }
          this.syncPresence(session, state.activeGame)
        }
      }),
      options.session.subscribe((session) => {
        this.closeRuntimes(
          (runtime) =>
            !session ||
            runtime.session.me.uid !== session.me.uid ||
            runtime.session.data !== session.data ||
            runtime.session.presence !== session.presence,
        )
        if (!session) {
          options.host.exitGame()
        }
      }),
    ]
  }

  create<TChannel>(active: ActiveGameSession): CreatedGameRuntime<TChannel> | null {
    const session = this.options.session.get()
    if (this.disposed || !session) {
      return null
    }
    const { host, events, team, session: currentSession } = this.options
    const { gameId, roomId, playerId } = active
    const sync: SyncManifest | undefined = host.getState().games[gameId]?.sync
    const resources = new GameResources(session.data, session.me.uid)
    const tokenContext: RoomTokenContext = {
      manifest: sync?.tokens ?? {},
      issuers: createTokenRegistry(host.getState().games),
    }
    const rooms = sync?.room
      ? createGameRooms(session.data, gameId, sync.room, tokenContext, resources)
      : null
    const channel = new EventBus<TChannel>()
    this.runtimes.add({ active, session, resources, clearChannel: () => channel.clear() })
    const key = entryKey(session.me.uid, active)
    const listeners = this.entryListeners.get(key) ?? new Set<(count: number) => void>()
    this.entryListeners.set(key, listeners)
    const context: CreatedGameRuntime<TChannel> = {
      get me() {
        const player = currentSession.get()?.me
        return player?.uid === session.me.uid ? player : session.me
      },
      teammates: team,
      entryCount: {
        get: () => this.entryCounts.get(key) ?? 0,
        subscribe: (listener) => {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
      },
      assets: resources.assets,
      office: session.office,
      tokens: createGameTokens({ session, active, sync, tokenContext, rooms, resources }),
      location: playerId ? { gameId, roomId, playerId } : { gameId, roomId },
      now: () => session.presence.now(),
      beforeDispose: (callback) => resources.beforeDispose(callback),
      openRoom: (targetRoomId) => session.data.openGameRoom(gameId, targetRoomId),
      ...createGameTransports({ session, active, sync, resources, connectPeer: this.connectPeer }),
      avatarArt: (spec, facing = 'down') => {
        const { skins, skinId } = host.getState()
        return resolveAvatarArt(spec, facing, [skins[skinId]?.lobby, skins.default?.lobby])
      },
      events: {
        emit: (eventType, payload) => {
          if (!KERNEL_HOST_CONFIG.ownedEvents.has(eventType)) {
            events.emit(eventType, payload)
          }
        },
        on: (eventType, handler) => events.on(eventType, handler),
      },
      actions: createGameActions({ host, events, currentSession, session, active }),
      channel,
    }
    return this.withRoom(context, rooms, active)
  }

  private withRoom<TChannel>(
    context: CreatedGameRuntime<TChannel>,
    rooms: GameRoomsPort<unknown, unknown> | null,
    active: ActiveGameSession,
  ): CreatedGameRuntime<TChannel> {
    if (!rooms) {
      return context
    }
    return Object.defineProperties(context, {
      rooms: { enumerable: true, value: rooms },
      room: { enumerable: true, get: () => rooms.open(active.roomId) },
    })
  }

  dispose(): void {
    this.disposed = true
    this.closeRuntimes(() => true)
    this.stops.splice(0).forEach((stop) => stop())
    this.entryListeners.clear()
    this.entryCounts.clear()
  }

  private closeRuntimes(
    matches: (runtime: { active: ActiveGameSession; session: SessionPort }) => boolean,
  ): void {
    for (const runtime of [...this.runtimes]) {
      if (!matches(runtime)) continue
      this.runtimes.delete(runtime)
      runtime.resources.dispose()
      runtime.clearChannel()
    }
  }

  private syncPresence(session: SessionPort | null, active: ActiveGameSession | null): void {
    if (!session) {
      return
    }
    session.presence.setInGame(active !== null)
    const location: PresenceLocation = active
      ? { area: 'game', gameId: active.gameId, roomId: active.roomId }
      : LOBBY
    session.presence
      .setLocation(location)
      .catch((error) => console.warn('Presence location update failed', error))
  }
}

export { GameRuntimeService }
export type { GameRuntimeOptions }

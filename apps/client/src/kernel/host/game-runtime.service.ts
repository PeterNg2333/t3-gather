import { KERNEL_HOST_CONFIG, LIVE_CONFIG, PEER_CONFIG } from '@/kernel/constants.ts'
import { EventBus } from '@/kernel/event-bus.ts'
import { kernelIceConfig } from '@/kernel/host/ice.resolver.ts'
import { openLiveChannel } from '@/kernel/host/live-channel.service.ts'
import { openPeerSession, type ConnectPeer } from '@/kernel/host/peer-session.service.ts'
import { SERVER_TIME } from '@/kernel/ports/data.port.ts'
import type { SessionPort } from '@/kernel/ports/session.port.ts'
import type { PartitionedRoom } from '@/kernel/ports/room.port.ts'
import type {
  ActiveGameSession,
  CreatedGameRuntime,
  EventBusContract,
  KernelServices,
  PluginHostContract,
  SyncManifest,
} from '@/kernel/types.ts'
import { GameActivityActionSchema, type PresenceLocation } from '@/shared/data/presence.dto.ts'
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

  constructor(options: GameRuntimeOptions) {
    this.options = options
    this.connectPeer = options.connectPeer ?? connectBrowserPeer
    this.stops = [
      options.host.subscribe((state, previous) => {
        if (state.activeGame !== previous.activeGame) {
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
        if (!session) {
          options.host.exitGame()
        }
      }),
    ]
  }

  create<TChannel>(active: ActiveGameSession): CreatedGameRuntime<TChannel> | null {
    const session = this.options.session.get()
    if (!session) {
      return null
    }
    const { host, events, team, session: currentSession } = this.options
    const { gameId, roomId, playerId } = active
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
      data: session.data,
      location: playerId ? { gameId, roomId, playerId } : { gameId, roomId },
      now: () => session.presence.now(),
      openRoom: (targetRoomId) => session.data.openGameRoom(gameId, targetRoomId),
      openRelay: (channelId) => session.relay?.open(`${gameId}~${channelId}`) ?? null,
      openPeer: (sessionId, peerOptions) => {
        const relay = session.relay
        if (!relay || !PEER_CONFIG.sessionIdPattern.test(sessionId)) return null
        const prefix = `${gameId}~${sessionId}~`
        return openPeerSession(session.me.uid, peerOptions, () => ({
          signal: relay.open(`${prefix}${PEER_CONFIG.signalSuffix}`),
          data: relay.open(`${prefix}${PEER_CONFIG.relaySuffix}`),
          ice: kernelIceConfig(),
          connect: this.connectPeer,
        }))
      },
      openLive: (spec) => {
        const live = session.live
        if (!live) return null
        const liveRoomId = spec.scope === 'global' ? LIVE_CONFIG.globalRoomId : roomId
        return openLiveChannel(spec, () =>
          live.open({ gameId, roomId: liveRoomId, channelId: spec.id }),
        )
      },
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
      actions: {
        activity: (action, durationMs = 8000) => {
          if (
            host.getState().activeGame !== active ||
            currentSession.get()?.presence !== session.presence ||
            !GameActivityActionSchema.safeParse(action).success ||
            !Number.isFinite(durationMs) ||
            durationMs <= 0
          )
            return
          const until = Math.round(session.presence.now() + Math.min(durationMs, 10_000))
          void session.presence
            .setLocation({ area: 'game', gameId, roomId, activity: { action, until } })
            .catch((error) => console.warn('Game activity presence failed', error))
        },
        exit: () => host.exitGame(),
        visit: (uid) => host.launchGame(gameId, roomId, uid),
        invite: async (uid) => {
          await session.data.add(
            { collection: 'invitations' },
            {
              fromUid: session.me.uid,
              toUid: uid,
              gameId,
              roomId,
              status: 'pending',
              createdAt: SERVER_TIME,
            },
          )
        },
        chat: (uid) => events.emit('chat:open-dm', { uid }),
        toast: (message, toastOptions) => host.toast(gameId, message, toastOptions),
      },
      channel: new EventBus<TChannel>(),
    }
    return this.withRoom(context, session, active)
  }

  private withRoom<TChannel>(
    context: CreatedGameRuntime<TChannel>,
    session: SessionPort,
    active: ActiveGameSession,
  ): CreatedGameRuntime<TChannel> {
    const sync: SyncManifest | undefined = this.options.host.getState().games[active.gameId]?.sync
    const spec = sync?.room
    if (!spec) {
      return context
    }
    let room: PartitionedRoom<unknown, unknown> | null = null
    return Object.defineProperty(context, 'room', {
      enumerable: true,
      get: () => (room ??= session.data.openPartitionedRoom(active.gameId, active.roomId, spec)),
    })
  }

  dispose(): void {
    this.stops.splice(0).forEach((stop) => stop())
    this.entryListeners.clear()
    this.entryCounts.clear()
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

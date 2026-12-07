import { KERNEL_HOST_CONFIG } from '@/kernel/constants.ts'
import { EventBus } from '@/kernel/event-bus.ts'
import { SERVER_TIME } from '@/kernel/ports/data.port.ts'
import type { SessionPort } from '@/kernel/ports/session.port.ts'
import type {
  ActiveGameSession,
  EventBusContract,
  GameRuntimeContext,
  KernelServices,
  PluginHostContract,
} from '@/kernel/types.ts'
import type { PresenceLocation } from '@/shared/data/presence.dto.ts'
import type { Dispose, KernelEvents } from '@/shared/types.ts'

interface GameRuntimeOptions extends KernelServices {
  host: PluginHostContract
  events: EventBusContract<KernelEvents>
}

const LOBBY: PresenceLocation = { area: 'lobby' }

class GameRuntimeService {
  private readonly options: GameRuntimeOptions
  private readonly stops: Dispose[]

  constructor(options: GameRuntimeOptions) {
    this.options = options
    this.stops = [
      options.host.subscribe((state, previous) => {
        if (state.activeGame !== previous.activeGame) {
          this.syncPresence(options.session.get(), state.activeGame)
        }
      }),
      options.session.subscribe((session) => {
        if (!session) {
          options.host.exitGame()
        }
      }),
    ]
  }

  create<TChannel>(active: ActiveGameSession): GameRuntimeContext<TChannel> | null {
    const session = this.options.session.get()
    if (!session) {
      return null
    }
    const { host, events, team, session: currentSession } = this.options
    const { gameId, roomId, playerId } = active
    return {
      get me() {
        const player = currentSession.get()?.me
        return player?.uid === session.me.uid ? player : session.me
      },
      teammates: team,
      data: session.data,
      location: playerId ? { gameId, roomId, playerId } : { gameId, roomId },
      now: () => session.presence.now(),
      openRoom: (targetRoomId) => session.data.openGameRoom(gameId, targetRoomId),
      events: {
        emit: (eventType, payload) => {
          if (!KERNEL_HOST_CONFIG.ownedEvents.has(eventType)) {
            events.emit(eventType, payload)
          }
        },
        on: (eventType, handler) => events.on(eventType, handler),
      },
      actions: {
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
  }

  dispose(): void {
    this.stops.splice(0).forEach((stop) => stop())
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

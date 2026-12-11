import { SERVER_TIME } from '@/kernel/ports/data.port.ts'
import type { SessionPort } from '@/kernel/ports/session.port.ts'
import type {
  ActiveGameSession,
  EventBusContract,
  GameActions,
  PluginHostContract,
} from '@/kernel/types.ts'
import { GameActivityActionSchema } from '@/shared/data/presence.dto.ts'
import type { KernelEvents, Readable } from '@/shared/types.ts'

interface GameActionOptions {
  host: PluginHostContract
  events: EventBusContract<KernelEvents>
  currentSession: Readable<SessionPort | null>
  session: SessionPort
  active: ActiveGameSession
}
const createGameActions = ({
  host,
  events,
  currentSession,
  session,
  active,
}: GameActionOptions): GameActions => {
  const { gameId, roomId } = active
  return {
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
  }
}

export { createGameActions }

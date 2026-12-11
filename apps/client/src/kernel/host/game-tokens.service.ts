import type { SessionPort } from '@/kernel/ports/session.port.ts'
import type { RoomTokenContext } from '@/kernel/ports/room.port.ts'
import type { GameTokensPort } from '@/kernel/ports/tokens.port.ts'
import type { ActiveGameSession, GameRoomsPort, SyncManifest } from '@/kernel/types.ts'
import { createGameRooms } from './game-rooms.service.ts'
import type { GameResources } from './game-resources.service.ts'

interface GameTokensOptions {
  session: SessionPort
  active: ActiveGameSession
  sync: SyncManifest | undefined
  tokenContext: RoomTokenContext
  rooms: GameRoomsPort<unknown, unknown> | null
  resources: GameResources
}
const createGameTokens = ({
  session,
  active,
  sync,
  tokenContext,
  rooms,
  resources,
}: GameTokensOptions): GameTokensPort => {
  const { roomId } = active
  const tokenRooms = new Map<string, GameRoomsPort<unknown, unknown>>()
  return {
    watch: (id, receive, fail, interest) => {
      resources.assertOpen()
      const issued = sync?.tokens?.issues?.some((candidate) => candidate.id === id)
      const use = sync?.tokens?.uses?.find((candidate) => candidate.id === id)
      const issuer = tokenContext.issuers.get(id)
      if ((!issued && !use) || !issuer)
        throw new Error('This game does not declare this token scope')
      const targetRoomId = issued ? roomId : use!.roomId
      const key = JSON.stringify([issuer.gameId, targetRoomId])
      let target = issued ? rooms : tokenRooms.get(key)
      if (!target) {
        target = createGameRooms(
          session.data,
          issuer.gameId,
          issuer.room,
          {
            issuers: tokenContext.issuers,
            manifest: {
              issues: [...tokenContext.issuers.values()]
                .filter((candidate) => candidate.gameId === issuer.gameId)
                .map((candidate) => candidate.spec),
            },
          },
          resources,
        )
        tokenRooms.set(key, target)
      }
      return target.open(targetRoomId).watchBalance(session.me.uid, id, receive, fail, interest)
    },
  }
}

export { createGameTokens }

import type { GameResources } from '@/kernel/host/game-resources.service.ts'
import { watchRoomDirectory } from '@/kernel/host/room-directory.service.ts'
import type { DataPort } from '@/kernel/ports/data.port.ts'
import type { PartitionedRoom, RoomSpec, RoomTokenContext } from '@/kernel/ports/room.port.ts'
import type { GameRoomsPort } from '@/kernel/types.ts'

const createGameRooms = <TBoard, TPart>(
  data: DataPort,
  gameId: string,
  spec: RoomSpec<TBoard, TPart>,
  tokens: RoomTokenContext,
  resources: GameResources,
): GameRoomsPort<TBoard, TPart> => {
  const rooms = new Map<string, PartitionedRoom<TBoard, TPart>>()
  return {
    open: (roomId) => {
      resources.assertOpen()
      const found = rooms.get(roomId)
      if (found) return found
      const source = data.openPartitionedRoom(gameId, roomId, spec, tokens)
      const room: PartitionedRoom<TBoard, TPart> = {
        watchBoard: (receive, fail, interest) =>
          resources.subscribe(() => source.watchBoard(receive, fail, interest)),
        watchPart: (key, receive, fail, interest) =>
          resources.subscribe(() => source.watchPart(key, receive, fail, interest)),
        watchBalance: (ownerUid, id, receive, fail, interest) =>
          resources.subscribe(() => source.watchBalance(ownerUid, id, receive, fail, interest)),
        transact: (keys, change, options) => {
          resources.assertOpen()
          return source.transact(keys, change, options)
        },
      }
      rooms.set(roomId, room)
      return room
    },
    watch: (receive, fail, interest) =>
      resources.subscribe(() => watchRoomDirectory(data, gameId, spec, receive, fail, interest)),
  }
}

export { createGameRooms }

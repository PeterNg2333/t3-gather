import { GAME_ROOMS } from '@/kernel/constants.ts'
import type { DataPort, FailHandler } from '@/kernel/ports/data.port.ts'
import type { Interest } from '@/kernel/ports/feed.port.ts'
import type { RoomSpec } from '@/kernel/ports/room.port.ts'
import type { GameRoomDoc } from '@/shared/data/game.dto.ts'
import type { Dispose } from '@/shared/types.ts'

interface RoomDirectoryEntry<TBoard> {
  roomId: string
  board: TBoard
}

const watchRoomDirectory = <TBoard, TPart>(
  data: DataPort,
  gameId: string,
  spec: RoomSpec<TBoard, TPart>,
  receive: (rooms: readonly RoomDirectoryEntry<TBoard>[]) => void,
  fail: FailHandler,
  interest: Interest = 'view',
): Dispose =>
  data.watchQuery(
    {
      collection: 'gameRooms',
      where: [{ field: 'gameId', op: '==', value: gameId }],
      limit: GAME_ROOMS.directoryLimit,
    },
    (docs) => {
      try {
        const preferred = new Map<string, GameRoomDoc>()
        for (const { data: room } of docs) {
          if (room.syncVersion === 1 || !preferred.has(room.roomId)) {
            preferred.set(room.roomId, room)
          }
        }
        const rooms = [...preferred].map(([roomId, stored]) => {
          if (stored.schemaVersion > spec.schemaVersion) {
            throw new Error(`Room "${roomId}" requires a newer game version.`)
          }
          const value =
            stored.syncVersion === 1 ? stored.state : spec.legacy?.readBoard?.(stored.state)
          const parsed = spec.board.safeParse(value)
          if (!parsed.success) throw new Error(`Room "${roomId}" does not match its schema.`)
          return { roomId, board: parsed.data }
        })
        receive(rooms)
      } catch (error) {
        fail(error instanceof Error ? error : new Error(String(error)))
      }
    },
    fail,
    interest,
  )

export { watchRoomDirectory }
export type { RoomDirectoryEntry }

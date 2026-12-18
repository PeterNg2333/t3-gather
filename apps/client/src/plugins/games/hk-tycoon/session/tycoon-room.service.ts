import type { Dispose, GameRoom, PartitionedRoom } from '@/kernel/sdk.ts'
import type { GameState } from '../model/game.dto.ts'
import type { HkTycoonBoard, HkTycoonPart } from '../model/sync.dto.ts'

const tycoonRoom = (
  room: PartitionedRoom<HkTycoonBoard, HkTycoonPart>,
): GameRoom<GameState | null> => ({
  subscribe: (receive, fail) => {
    let disposed = false
    let stop: Dispose | undefined
    void (async () => {
      try {
        await room.transact([], () => ({}))
        if (disposed) return
        const unsubscribe = room.watchBoard(
          (board) => {
            if (!disposed) receive(board.game)
          },
          (error) => {
            if (!disposed) fail(error)
          },
        )
        if (disposed) unsubscribe()
        else stop = unsubscribe
      } catch (cause) {
        if (!disposed) fail(cause instanceof Error ? cause : new Error(String(cause)))
      }
    })()
    return () => {
      if (disposed) return
      disposed = true
      stop?.()
    }
  },
  transact: (change) =>
    room.transact([], (view, turn) => ({ board: { game: change(view.board.game, turn) } })),
})

export { tycoonRoom }

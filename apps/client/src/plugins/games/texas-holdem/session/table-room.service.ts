import type { Dispose, GameRoom, PartitionedRoom } from '@/kernel/sdk.ts'
import type { HoldemBoard, HoldemPart } from '../model/sync.dto.ts'
import type { TableState } from '../model/table.dto.ts'

const tableRoom = (
  room: PartitionedRoom<HoldemBoard, HoldemPart>,
): GameRoom<TableState | null> => ({
  subscribe: (receive, fail) => {
    let disposed = false
    let stop: Dispose | undefined
    void (async () => {
      try {
        await room.transact([], () => ({}))
        if (disposed) return
        const unsubscribe = room.watchBoard(
          (board) => {
            if (!disposed) receive(board.table)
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
    room.transact([], (view, turn) => ({ board: { table: change(view.board.table, turn) } })),
})

export { tableRoom }

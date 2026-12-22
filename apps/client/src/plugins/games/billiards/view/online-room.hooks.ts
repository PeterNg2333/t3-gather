import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PartitionedRoom } from '@/kernel/sdk.ts'
import type { MatchRules, Shot } from '@/plugins/games/billiards/model/billiards.types.ts'
import type { BilliardsRoomState, RecordedShot } from '@/plugins/games/billiards/model/room.dto.ts'
import {
  advanceOnlineRack,
  leaveTable,
  placeOnlineCue,
  returnToLobby,
  selectOnlinePocket,
  sitAtTable,
  startOnlineMatch,
  takeOnlineShot,
  updateRoomRules,
} from '@/plugins/games/billiards/model/room.reducer.ts'
import type { Seat } from '@/plugins/games/billiards/model/rules.reducer.ts'
import type {
  BilliardsBoard,
  BilliardsPart,
  BilliardsRuntime,
} from '@/plugins/games/billiards/model/sync.dto.ts'

interface ScopedBoardState {
  roomId: string
  room: BilliardsRoomState | null
  error: string
}

const subscribeBoard = (
  handle: PartitionedRoom<BilliardsBoard, BilliardsPart>,
  onBoard: (table: BilliardsRoomState | null) => void,
  onError: (message: string) => void,
): (() => void) => {
  let disposed = false
  let stop: (() => void) | undefined
  void (async () => {
    try {
      await handle.transact([], () => ({}))
      if (disposed) return
      const unsub = handle.watchBoard(
        (board) => {
          if (!disposed) onBoard(board.table)
        },
        (cause) => {
          if (!disposed) onError(cause.message)
        },
      )
      if (disposed) unsub()
      else stop = unsub
    } catch (cause) {
      if (!disposed) onError(cause instanceof Error ? cause.message : String(cause))
    }
  })()
  return () => {
    disposed = true
    stop?.()
  }
}

const useOnlineRoom = (
  runtime: BilliardsRuntime,
  roomId: string,
  enabled: boolean,
  onShotRecorded: (recorded: RecordedShot) => void,
) => {
  const [boardState, setBoardState] = useState<ScopedBoardState>({
    roomId,
    room: null,
    error: '',
  })
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const onShotRef = useRef(onShotRecorded)

  useLayoutEffect(() => {
    onShotRef.current = onShotRecorded
  })

  useEffect(() => {
    if (!enabled) return
    let initialized = false
    let lastSeq = 0
    const handle = runtime.rooms.open(roomId)
    return subscribeBoard(
      handle,
      (next) => {
        const seq = next?.lastShot?.seq ?? 0
        if (initialized && next?.lastShot && seq > lastSeq) {
          onShotRef.current(next.lastShot)
        }
        initialized = true
        lastSeq = seq
        setBoardState({ roomId, room: next, error: '' })
      },
      (message) => {
        setBoardState((current) => ({
          roomId,
          room: current.roomId === roomId ? current.room : null,
          error: message,
        }))
      },
    )
  }, [enabled, roomId, runtime.rooms])

  const mutate = useCallback(
    async (
      change: (current: BilliardsRoomState | null, now: number) => BilliardsRoomState | null,
    ) => {
      if (!enabled) return
      setBusy(true)
      setActionError('')
      try {
        const handle = runtime.rooms.open(roomId)
        await handle.transact([], (view, turn) => ({
          board: { table: change(view.board.table, turn.now) },
        }))
      } catch (cause) {
        setActionError(cause instanceof Error ? cause.message : String(cause))
      } finally {
        setBusy(false)
      }
    },
    [enabled, roomId, runtime.rooms],
  )

  const actor = { uid: runtime.me.uid, name: runtime.me.displayName || 'Player' }
  const room = enabled && boardState.roomId === roomId ? boardState.room : null
  const subError = enabled && boardState.roomId === roomId ? boardState.error : ''

  return {
    room,
    busy,
    error: actionError || subError,
    sit: (seat: Seat) => void mutate((current, now) => sitAtTable(current, actor, seat, now)),
    leave: () => void mutate((current, now) => leaveTable(current, actor.uid, now)),
    updateRules: (patch: Partial<MatchRules>) =>
      void mutate((current, now) => updateRoomRules(current, actor.uid, patch, now)),
    start: () => void mutate((current, now) => startOnlineMatch(current, actor.uid, now)),
    shoot: (shot: Shot) =>
      void mutate((current, now) => takeOnlineShot(current, actor.uid, shot, now)),
    place: (x: number, y: number) =>
      void mutate((current, now) => placeOnlineCue(current, actor.uid, x, y, now)),
    callPocket: (pocketId: number) =>
      void mutate((current, now) => selectOnlinePocket(current, actor.uid, pocketId, now)),
    nextRack: () => void mutate((current, now) => advanceOnlineRack(current, actor.uid, now)),
    returnLobby: () => void mutate((current, now) => returnToLobby(current, actor.uid, now)),
  }
}

export { useOnlineRoom }

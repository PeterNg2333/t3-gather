import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { GameRuntimeContext, Readable, Teammate } from '@/kernel/sdk.ts'
import { TABLE_IDS } from '@/plugins/games/big-two/model/constants.ts'
import { browserRandom } from '@/plugins/games/big-two/model/deck-lock.helper.ts'
import { FARM_COINS, type BigTwoRuntime } from '@/plugins/games/big-two/model/sync.dto.ts'
import type { TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import { Bankroll } from '@/plugins/games/big-two/session/bankroll.service.ts'
import { browserStorage, createKeyStore } from '@/plugins/games/big-two/session/key-store.helper.ts'
import { tableRoom } from '@/plugins/games/big-two/session/table-room.service.ts'
import {
  TableSession,
  initialTableView,
} from '@/plugins/games/big-two/session/table-session.service.ts'

interface TableSlot {
  id: string
  table: TableState | null
  error: string
}

interface SessionRuntime {
  rooms: BigTwoRuntime['rooms']
  me: GameRuntimeContext['me']
  now: GameRuntimeContext['now']
  teammates: Readable<readonly Teammate[]>
}

const playerName = (runtime: Pick<GameRuntimeContext, 'me'>) =>
  runtime.me.displayName.trim() || 'Player'

const useTables = (rooms: BigTwoRuntime['rooms']) => {
  const [slots, setSlots] = useState<TableSlot[] | null>(null)
  const [error, setError] = useState('')
  useEffect(
    () =>
      rooms.watch(
        (entries) => {
          const byId = new Map(entries.map((entry) => [entry.roomId, entry.board.table]))
          setSlots(TABLE_IDS.map((id) => ({ id, table: byId.get(id) ?? null, error: '' })))
        },
        (failure) => setError(failure.message),
      ),
    [rooms],
  )
  return { slots, error }
}

const useFarmCoins = (tokens: BigTwoRuntime['tokens']) => {
  const [coins, setCoins] = useState<number | null | undefined>(undefined)
  useEffect(() => tokens.watch(FARM_COINS, setCoins, () => setCoins(null)), [tokens])
  return coins
}

const useBankroll = (runtime: Pick<BigTwoRuntime, 'rooms' | 'me'>) => {
  const { rooms } = runtime
  const { uid } = runtime.me
  const name = playerName(runtime)
  return useMemo(() => new Bankroll(rooms, { uid, name }), [rooms, uid, name])
}

const useKeyStore = () => useMemo(() => createKeyStore(browserRandom, browserStorage()), [])

const useTableSession = (runtime: SessionRuntime, tableId: string) => {
  const [view, setView] = useState(initialTableView)
  const session = useRef<TableSession | null>(null)
  const keys = useKeyStore()
  const { rooms, now, teammates } = runtime
  const { uid } = runtime.me
  const name = playerName(runtime)
  useEffect(() => {
    const presence = {
      get: () => teammates.get(),
      subscribe: (listener: () => void) => teammates.subscribe(listener),
    }
    const current = new TableSession(
      tableRoom(rooms.open(tableId)),
      { tableId, uid, name, now, keys, random: browserRandom, presence },
      setView,
    )
    session.current = current
    return () => {
      session.current = null
      current.dispose()
    }
  }, [rooms, tableId, uid, name, now, keys, teammates])
  return { view, session }
}

const useClock = (now: () => number, intervalMs = 1000) => {
  const [clock, setClock] = useState(now)
  useEffect(() => {
    const timer = setInterval(() => setClock(now()), intervalMs)
    return () => clearInterval(timer)
  }, [now, intervalMs])
  return clock
}

const useTimedFlag = (initial: boolean, durationMs: number) => {
  const [visible, setVisible] = useState(initial)
  useEffect(() => {
    if (!visible) return
    const timer = setTimeout(() => setVisible(false), durationMs)
    return () => clearTimeout(timer)
  }, [visible, durationMs])
  return visible
}

const useDialogFocus = (target: RefObject<HTMLElement | null>) => {
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    target.current?.focus()
    return () => opener?.focus()
  }, [target])
}

export {
  useBankroll,
  useClock,
  useDialogFocus,
  useTimedFlag,
  useFarmCoins,
  useKeyStore,
  useTableSession,
  useTables,
}
export type { SessionRuntime, TableSlot }

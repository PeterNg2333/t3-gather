import { useEffect, useMemo, useRef, useState } from 'react'
import type { GameRuntimeContext } from '@/kernel/sdk.ts'
import { TABLE_IDS } from '@/plugins/games/texas-holdem/model/constants.ts'
import { FARM_COINS, type HoldemRuntime } from '../model/sync.dto.ts'
import { browserRandom } from '@/plugins/games/texas-holdem/model/deck-lock.helper.ts'
import type { TableState } from '@/plugins/games/texas-holdem/model/table.dto.ts'
import { Bankroll } from '@/plugins/games/texas-holdem/session/bankroll.service.ts'
import { tableRoom } from '../session/table-room.service.ts'
import { createCardMemo } from '@/plugins/games/texas-holdem/session/card-memo.helper.ts'
import {
  browserStorage,
  createKeyStore,
} from '@/plugins/games/texas-holdem/session/key-store.helper.ts'
import {
  TableSession,
  initialTableView,
} from '@/plugins/games/texas-holdem/session/table-session.service.ts'

interface TableSlot {
  id: string
  table: TableState | null
  error: string
}

const playerName = (runtime: Pick<GameRuntimeContext, 'me'>) =>
  runtime.me.displayName.trim() || 'Player'

const useTables = (rooms: HoldemRuntime['rooms']) => {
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

const useFarmCoins = (tokens: HoldemRuntime['tokens']) => {
  const [coins, setCoins] = useState<number | null | undefined>(undefined)
  useEffect(() => tokens.watch(FARM_COINS, setCoins, () => setCoins(null)), [tokens])
  return coins
}

const useBankroll = (runtime: Pick<HoldemRuntime, 'rooms' | 'me'>) => {
  const { rooms } = runtime
  const { uid } = runtime.me
  const name = playerName(runtime)
  return useMemo(() => new Bankroll(rooms, { uid, name }), [rooms, uid, name])
}

const useKeyStore = () => useMemo(() => createKeyStore(browserRandom, browserStorage()), [])

const useCardMemo = () => useMemo(() => createCardMemo(browserStorage()), [])

const useTableSession = (runtime: Pick<HoldemRuntime, 'rooms' | 'me' | 'now'>, tableId: string) => {
  const [view, setView] = useState(initialTableView)
  const session = useRef<TableSession | null>(null)
  const keys = useKeyStore()
  const memo = useCardMemo()
  const { rooms, now } = runtime
  const { uid } = runtime.me
  const name = playerName(runtime)
  useEffect(() => {
    const current = new TableSession(
      tableRoom(rooms.open(tableId)),
      { tableId, uid, name, now, keys, memo, random: browserRandom },
      setView,
    )
    session.current = current
    return () => {
      session.current = null
      current.dispose()
    }
  }, [rooms, tableId, uid, name, now, keys, memo])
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

export { useBankroll, useClock, useFarmCoins, useTableSession, useTables }
export type { TableSlot }

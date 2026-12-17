import { useEffect, useMemo, useRef, useState } from 'react'
import type { DataPort, GameRuntimeContext, Readable, Teammate } from '@/kernel/sdk.ts'
import { BIG_TWO_PLUGIN_ID, TABLE_IDS } from '@/plugins/games/big-two/model/constants.ts'
import { browserRandom } from '@/plugins/games/big-two/model/deck-lock.helper.ts'
import { readTable, type TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import { Bankroll, watchFarmCoins } from '@/plugins/games/big-two/session/bankroll.service.ts'
import { browserStorage, createKeyStore } from '@/plugins/games/big-two/session/key-store.helper.ts'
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
  openRoom: GameRuntimeContext['openRoom']
  me: GameRuntimeContext['me']
  now: GameRuntimeContext['now']
  teammates: Readable<readonly Teammate[]>
}

const playerName = (runtime: Pick<GameRuntimeContext, 'me'>) =>
  runtime.me.displayName.trim() || 'Player'

const useTables = (data: DataPort) => {
  const [slots, setSlots] = useState<TableSlot[] | null>(null)
  const [error, setError] = useState('')
  useEffect(
    () =>
      data.watchQuery(
        {
          collection: 'gameRooms',
          where: [{ field: 'gameId', op: '==', value: BIG_TWO_PLUGIN_ID }],
          limit: TABLE_IDS.length * 2,
        },
        (docs) => {
          const byId = new Map(docs.map((doc) => [doc.data.roomId, doc.data.state]))
          setSlots(
            TABLE_IDS.map((id) => {
              try {
                return { id, table: readTable(byId.get(id) ?? null), error: '' }
              } catch (failure) {
                return { id, table: null, error: (failure as Error).message }
              }
            }),
          )
        },
        (failure) => setError(failure.message),
      ),
    [data],
  )
  return { slots, error }
}

const useFarmCoins = (data: DataPort, uid: string) => {
  const [coins, setCoins] = useState<number | null | undefined>(undefined)
  useEffect(() => watchFarmCoins(data, uid, setCoins, () => setCoins(null)), [data, uid])
  return coins
}

const useBankroll = (runtime: Pick<GameRuntimeContext, 'data' | 'me' | 'now'>) => {
  const { data, now } = runtime
  const { uid } = runtime.me
  const name = playerName(runtime)
  return useMemo(() => new Bankroll(data, { uid, name }, now), [data, uid, name, now])
}

const useKeyStore = () => useMemo(() => createKeyStore(browserRandom, browserStorage()), [])

const useTableSession = (runtime: SessionRuntime, tableId: string) => {
  const [view, setView] = useState(initialTableView)
  const session = useRef<TableSession | null>(null)
  const keys = useKeyStore()
  const { openRoom, now, teammates } = runtime
  const { uid } = runtime.me
  const name = playerName(runtime)
  useEffect(() => {
    const presence = {
      get: () => teammates.get(),
      subscribe: (listener: () => void) => teammates.subscribe(listener),
    }
    const current = new TableSession(
      openRoom<unknown>(tableId),
      { tableId, uid, name, now, keys, random: browserRandom, presence },
      setView,
    )
    session.current = current
    return () => {
      session.current = null
      current.dispose()
    }
  }, [openRoom, tableId, uid, name, now, keys, teammates])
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

export { useBankroll, useClock, useFarmCoins, useKeyStore, useTableSession, useTables }
export type { SessionRuntime, TableSlot }

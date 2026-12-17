import { useState } from 'react'
import type { GameRuntimeContext } from '@/kernel/sdk.ts'
import { useBankroll, useFarmCoins, useTables } from './view/big-two.hooks.ts'
import { Lobby } from './view/Lobby.tsx'
import { TableScreen } from './view/TableScreen.tsx'
import './big-two.css'

const BigTwo = (runtime: GameRuntimeContext) => {
  const { uid, displayName } = runtime.me
  const [tableId, setTableId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const tables = useTables(runtime.data)
  const coins = useFarmCoins(runtime.data, uid)
  const bankroll = useBankroll(runtime)

  const run = async (task: () => Promise<void>, after?: () => void) => {
    setBusy(true)
    setError('')
    try {
      await task()
      after?.()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const open = (id: string, options: { name: string; pointValue: number; buyIn: number }) =>
    void run(
      () => bankroll.open(id, options),
      () => setTableId(id),
    )
  const collect = (id: string) => void run(() => bankroll.collect(id))

  return (
    <div className="big-two">
      {tableId ? (
        <TableScreen
          key={tableId}
          runtime={runtime}
          tableId={tableId}
          coins={coins}
          bankroll={bankroll}
          onBack={() => setTableId(null)}
        />
      ) : (
        <Lobby
          uid={uid}
          defaultName={`${displayName.trim() || 'My'}'s table`.slice(0, 40)}
          slots={tables.slots}
          coins={coins}
          busy={busy}
          error={error || tables.error}
          onOpen={open}
          onEnter={setTableId}
          onCollect={collect}
        />
      )}
    </div>
  )
}

export default BigTwo

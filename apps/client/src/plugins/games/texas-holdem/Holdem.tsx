import { useState } from 'react'
import type { GameRuntimeContext } from '@/kernel/sdk.ts'
import type { Blinds } from '@/plugins/games/texas-holdem/model/table.dto.ts'
import { useBankroll, useFarmCoins, useTables } from './view/holdem.hooks.ts'
import { Lobby } from './view/Lobby.tsx'
import { TableScreen } from './view/TableScreen.tsx'
import './holdem.css'

const Holdem = (runtime: GameRuntimeContext) => {
  const { uid, displayName } = runtime.me
  const [tableId, setTableId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const tables = useTables(runtime.data)
  const coins = useFarmCoins(runtime.data, uid)
  const bankroll = useBankroll(runtime)

  const open = async (id: string, options: { name: string; blinds: Blinds; buyIn: number }) => {
    setBusy(true)
    setError('')
    try {
      await bankroll.open(id, { ...options, seat: 0 })
      setTableId(id)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="holdem">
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
          onOpen={(id, options) => void open(id, options)}
          onEnter={setTableId}
        />
      )}
    </div>
  )
}

export default Holdem

import { useState } from 'react'
import type { HoldemRuntime } from '../model/sync.dto.ts'
import { nameOf } from '@/plugins/games/texas-holdem/model/hand-flow.helper.ts'
import { actionsOf, historyOf } from '@/plugins/games/texas-holdem/model/hand-log.helper.ts'
import { canStartHand } from '@/plugins/games/texas-holdem/model/table.reducer.ts'
import type { Bankroll } from '@/plugins/games/texas-holdem/session/bankroll.service.ts'
import { ActionBar } from './ActionBar.tsx'
import { ActionLines } from './ActionLines.tsx'
import { actionColumns } from './action-lines.helper.ts'
import { BuyInForm } from './BuyInForm.tsx'
import { useClock, useTableSession } from './holdem.hooks.ts'
import { HandHistory } from './HandHistory.tsx'
import { PokerTable } from './PokerTable.tsx'
import { TableControls } from './TableControls.tsx'
import { canLeave, mySeat, myTurn, secondsLeft, statusLine } from './table-view.helper.ts'

interface TableScreenProps {
  runtime: Pick<HoldemRuntime, 'rooms' | 'me' | 'now'>
  tableId: string
  coins: number | null | undefined
  bankroll: Bankroll
  onBack(): void
}

const useMoneyAction = () => {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (task: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await task()
      return true
    } catch (failure) {
      setError((failure as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}

const TableScreen = ({ runtime, tableId, coins, bankroll, onBack }: TableScreenProps) => {
  const { uid } = runtime.me
  const { view, session } = useTableSession(runtime, tableId)
  const clock = useClock(runtime.now)
  const money = useMoneyAction()
  const [sitAt, setSitAt] = useState<number | null>(null)
  const { table } = view
  if (view.loading)
    return (
      <p className="holdem-surface holdem-notice" role="status">
        Opening table…
      </p>
    )
  if (!table || !table.hostUid) {
    return (
      <div className="holdem-surface holdem-notice">
        <p>This table is closed.</p>
        <button type="button" className="holdem-pill" onClick={onBack}>
          Back to tables
        </button>
      </div>
    )
  }
  const seatIndex = mySeat(table, uid)
  const turn = myTurn(table, uid)
  const busy = view.busy || money.busy
  const leave = () => void money.run(() => bankroll.leave(tableId)).then((ok) => ok && onBack())
  const sit = (buyIn: number, seat: number) =>
    void money.run(() => bankroll.sit(tableId, { seat, buyIn })).then((ok) => ok && setSitAt(null))
  return (
    <div className="holdem-table">
      <header className="holdem-heading">
        <div className="holdem-plate">
          <button
            type="button"
            className="holdem-pill holdem-pill-quiet holdem-pill-mid"
            onClick={onBack}
          >
            ← Tables
          </button>
          <div>
            <h3 className="holdem-title">{table.name}</h3>
            <p className="holdem-hint">
              Blinds {table.blinds.small}/{table.blinds.big}
              {table.hand ? ` · Hand #${table.hand.no}` : ''}
            </p>
          </div>
        </div>
        <p className="holdem-status" aria-live="polite">
          {statusLine(table)}
        </p>
      </header>
      <div className="holdem-main">
        <div className="holdem-play">
          <PokerTable
            table={table}
            uid={uid}
            myCards={view.myCards}
            canSit={seatIndex < 0 && sitAt === null}
            onSit={setSitAt}
          />
          {(view.error || money.error) && (
            <p className="holdem-error" role="alert">
              {money.error || view.error}
            </p>
          )}
          {turn && (
            <ActionBar
              key={`${table.hand?.no}-${turn.minTo}`}
              turn={turn}
              busy={busy}
              seconds={secondsLeft(table.hand, clock)}
              onAct={(action) => void session.current?.act(action)}
            />
          )}
          {sitAt !== null && (
            <BuyInForm
              blinds={table.blinds}
              coins={coins}
              busy={busy}
              label={`Sit in seat ${sitAt + 1}`}
              onSubmit={(buyIn) => sit(buyIn, sitAt)}
              onCancel={() => setSitAt(null)}
            />
          )}
          {seatIndex >= 0 && (
            <TableControls
              table={table}
              uid={uid}
              busy={busy}
              canDeal={!table.running && canStartHand(table, clock)}
              canLeave={canLeave(table, uid)}
              session={session.current}
              onLeave={leave}
            />
          )}
          {table.hand && (
            <ActionLines
              label={`Hand ${table.hand.no} action lines`}
              columns={actionColumns(
                actionsOf(table.hand),
                (player) => nameOf(table, player),
                table.hand.board.length,
              )}
            />
          )}
        </div>
        <HandHistory history={historyOf(table)} myHistory={view.myHistory} uid={uid} />
      </div>
    </div>
  )
}

export { TableScreen }

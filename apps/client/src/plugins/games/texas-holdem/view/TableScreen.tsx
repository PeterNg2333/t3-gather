import { useState } from 'react'
import type { GameRuntimeContext } from '@/kernel/sdk.ts'
import { BOARD_SIZE } from '@/plugins/games/texas-holdem/model/constants.ts'
import type { TableState } from '@/plugins/games/texas-holdem/model/table.dto.ts'
import { canStartHand } from '@/plugins/games/texas-holdem/model/table.reducer.ts'
import type { Bankroll } from '@/plugins/games/texas-holdem/session/bankroll.service.ts'
import { ActionBar } from './ActionBar.tsx'
import { BuyInForm } from './BuyInForm.tsx'
import { useClock, useTableSession } from './holdem.hooks.ts'
import { PlayingCard } from './PlayingCard.tsx'
import { SeatCard } from './SeatCard.tsx'
import { TableControls } from './TableControls.tsx'
import { canLeave, mySeat, myTurn, potLabel, secondsLeft, statusLine } from './table-view.helper.ts'

interface TableScreenProps {
  runtime: Pick<GameRuntimeContext, 'openRoom' | 'me' | 'now'>
  tableId: string
  coins: number | null | undefined
  bankroll: Bankroll
  onBack(): void
}

const Board = ({ table }: { table: TableState }) => {
  const board = table.hand?.board ?? []
  return (
    <div className="holdem-felt">
      <div className="holdem-board" aria-label="Board cards">
        {Array.from({ length: BOARD_SIZE }, (_, index) =>
          index < board.length ? (
            <PlayingCard key={index} card={board[index]} />
          ) : (
            <span key={index} className="holdem-card holdem-card-slot" aria-hidden="true" />
          ),
        )}
      </div>
      <p className="holdem-pot">Pot {potLabel(table.hand)}</p>
    </div>
  )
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
      <p className="holdem-notice" role="status">
        Opening table…
      </p>
    )
  if (!table || !table.hostUid) {
    return (
      <div className="holdem-notice">
        <p>This table is closed.</p>
        <button type="button" onClick={onBack}>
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
        <div>
          <button type="button" className="holdem-quiet" onClick={onBack}>
            ← Tables
          </button>
          <h3>{table.name}</h3>
          <p className="holdem-hint">
            Blinds {table.blinds.small}/{table.blinds.big}
            {table.hand ? ` · Hand #${table.hand.no}` : ''}
          </p>
        </div>
        <p className="holdem-status" aria-live="polite">
          {statusLine(table)}
        </p>
      </header>
      <Board table={table} />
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
      <ul className="holdem-seats" aria-label="Seats">
        {table.seats.map((seat, index) => (
          <SeatCard
            key={index}
            index={index}
            seat={seat}
            hand={table.hand}
            isMe={seat?.uid === uid}
            myCards={seat?.uid === uid ? view.myCards : null}
            canSit={seatIndex < 0 && sitAt === null}
            onSit={() => setSitAt(index)}
          />
        ))}
      </ul>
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
      {table.log.length > 0 && (
        <ol className="holdem-log" aria-label="Recent hands">
          {table.log.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ol>
      )}
    </div>
  )
}

export { TableScreen }

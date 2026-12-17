import { useState } from 'react'
import type { BigTwoRuntime } from '@/plugins/games/big-two/model/sync.dto.ts'
import { canEndRoom, canLeave, canStart, mySeat, startIssueText } from './big-two-view.helper.ts'
import type { Bankroll } from '@/plugins/games/big-two/session/bankroll.service.ts'
import { useClock, useTableSession } from './big-two.hooks.ts'
import { GameTab } from './GameTab.tsx'
import { HistoryTab } from './HistoryTab.tsx'
import { RulesTab } from './RulesTab.tsx'
import { EndedNotice, TableHeading, TableTabs } from './TableChrome.tsx'

interface TableScreenProps {
  runtime: BigTwoRuntime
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
  const [tab, setTab] = useState<'game' | 'rules' | 'history'>('game')
  const [sitAt, setSitAt] = useState<number | null>(null)
  const [topUp, setTopUp] = useState(false)
  const { table } = view
  if (view.loading) {
    return (
      <p className="big-two-notice" role="status">
        Opening room…
      </p>
    )
  }
  if (!table || !table.hostUid) return <EndedNotice onBack={onBack} />
  const seatIndex = mySeat(table, uid)
  const seat = seatIndex >= 0 ? table.seats[seatIndex] : null
  const host = table.hostUid === uid
  const paused = table.pause !== null
  const busy = view.busy || money.busy
  const game = table.game
  const liveGame = game !== null && ['shuffle', 'deal', 'play', 'scoring'].includes(game.phase)
  const issue = startIssueText(table, clock)
  const errorText = money.error || view.error

  const leave = () => {
    void money
      .run(() => bankroll.leave(tableId))
      .then((ok) => {
        if (ok) onBack()
      })
  }
  const sit = (seatNumber: number, buyIn: number) => {
    void money
      .run(() => bankroll.sit(tableId, { seat: seatNumber, buyIn }))
      .then((ok) => {
        if (ok) setSitAt(null)
      })
  }
  const addCoins = (amount: number) => {
    void money
      .run(() => bankroll.topUp(tableId, amount))
      .then((ok) => {
        if (ok) setTopUp(false)
      })
  }

  return (
    <div className="big-two-table">
      <TableHeading table={table} game={game} seatIndex={seatIndex} onBack={onBack} />
      <TableTabs tab={tab} onTab={setTab} />
      {errorText !== '' && (
        <p className="big-two-error" role="alert">
          {errorText}
        </p>
      )}
      {tab === 'rules' && <RulesTab pointValue={table.pointValue} options={table.options} />}
      {tab === 'history' && <HistoryTab table={table} />}
      {tab === 'game' && (
        <GameTab
          table={table}
          view={view}
          uid={uid}
          seat={seat}
          seatIndex={seatIndex}
          host={host}
          paused={paused}
          busy={busy}
          liveGame={liveGame}
          canEnd={canEndRoom(table)}
          canLeaveNow={canLeave(table)}
          startable={canStart(table, clock)}
          issue={issue}
          clock={clock}
          coins={coins}
          sitAt={sitAt}
          topUp={topUp}
          session={session}
          onResume={() => void session.current?.resume()}
          onPick={setSitAt}
          onCancelPick={() => setSitAt(null)}
          onSit={sit}
          onStart={() => void session.current?.startGame()}
          onEnd={() => void session.current?.endRoom()}
          onLeave={leave}
          onOpenTopUp={() => setTopUp(true)}
          onCloseTopUp={() => setTopUp(false)}
          onTopUp={addCoins}
        />
      )}
    </div>
  )
}

export { TableScreen }

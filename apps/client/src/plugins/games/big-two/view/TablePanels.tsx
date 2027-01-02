import { formatCoins } from '@/plugins/games/big-two/model/coins.helper.ts'
import { MAX_SEATS, MIN_SEATS } from '@/plugins/games/big-two/model/constants.ts'
import { hasOpenGame } from '@/plugins/games/big-two/model/table.reducer.ts'
import type { Game, Seat, TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import type { TableView } from '@/plugins/games/big-two/session/table-session.service.ts'
import { BuyInForm } from './BuyInForm.tsx'
import { Hand } from './Hand.tsx'
import { roundTrail } from './round-trail.helper.ts'
import { SeatBadge } from './SeatBadge.tsx'
import { seatPosition } from './seat-layout.helper.ts'
import { TopUpForm } from './TopUpForm.tsx'

const canSitAt = (seatIndex: number, sitAt: number | null, seat: Seat | null, locked: boolean) =>
  seatIndex < 0 && sitAt === null && seat === null && !locked

const SeatsList = ({
  table,
  uid,
  seatIndex,
  sitAt,
  paused,
  clock,
  onPick,
}: {
  table: TableState
  uid: string
  seatIndex: number
  sitAt: number | null
  paused: boolean
  clock: number
  onPick(index: number): void
}) => {
  const trail = roundTrail(table.game)
  return (
    <ul className="big-two-seats" aria-label="座位">
      {table.seats.map((current, index) => (
        <SeatBadge
          key={index}
          index={index}
          position={seatPosition(index, seatIndex)}
          seat={current}
          table={table}
          trail={current ? trail.get(current.uid) : undefined}
          isMe={current?.uid === uid}
          canSit={canSitAt(seatIndex, sitAt, current, paused || hasOpenGame(table))}
          clock={clock}
          onSit={() => onPick(index)}
        />
      ))}
    </ul>
  )
}

const SeatPicker = ({
  table,
  seatIndex,
  sitAt,
  coins,
  busy,
  onCancelPick,
  onSit,
}: {
  table: TableState
  seatIndex: number
  sitAt: number | null
  coins: number | null | undefined
  busy: boolean
  onCancelPick(): void
  onSit(seatNumber: number, buyIn: number): void
}) => {
  if (seatIndex >= 0) return null
  if (hasOpenGame(table)) {
    return <p className="big-two-hint">呢局玩緊，等完咗先可以坐低。</p>
  }
  const selectedSeat = sitAt !== null && table.seats[sitAt] === null ? sitAt : null
  if (selectedSeat === null) {
    return (
      <p className="big-two-hint">
        {sitAt === null ? '揀個空位坐低，或者淨係睇枱都得。' : '呢個位有人坐咗，揀過第二個位啦。'}
      </p>
    )
  }
  return (
    <BuyInForm
      key={selectedSeat}
      pointValue={table.pointValue}
      options={table.options}
      coins={coins}
      busy={busy}
      label={`坐 ${selectedSeat + 1} 號位`}
      onSubmit={(buyIn) => onSit(selectedSeat, buyIn)}
      onCancel={onCancelPick}
    />
  )
}

const HandSection = ({
  seat,
  game,
  table,
  view,
  uid,
  busy,
  paused,
  session,
}: {
  seat: Seat | null
  game: Game | null
  table: TableState
  view: TableView
  uid: string
  busy: boolean
  paused: boolean
  session: { current: { play(cards: number[]): Promise<void>; pass(): Promise<void> } | null }
}) => {
  if (!seat || !game || game.phase !== 'play') return null
  return (
    <Hand
      cards={(view.myHand ?? []).map((entry) => entry.card)}
      game={game}
      options={table.options}
      uid={uid}
      busy={busy}
      locked={paused || game.toAct === null}
      onPlay={(cards) => void session.current?.play(cards)}
      onPass={() => void session.current?.pass()}
    />
  )
}

const ControlButtons = ({
  host,
  liveGame,
  canEnd,
  canLeaveNow,
  busy,
  startable,
  paused,
  stack,
  onStart,
  onEnd,
  onTopUp,
  onLeave,
}: {
  host: boolean
  liveGame: boolean
  canEnd: boolean
  canLeaveNow: boolean
  busy: boolean
  startable: boolean
  paused: boolean
  stack: number
  onStart(): void
  onEnd(): void
  onTopUp(): void
  onLeave(): void
}) => (
  <div className="big-two-row big-two-row-center">
    {host && !liveGame && (
      <button
        type="button"
        className="big-two-pill"
        disabled={busy || !startable || paused}
        onClick={() => onStart()}
      >
        開局
      </button>
    )}
    {host && canEnd && (
      <button type="button" className="big-two-pill" disabled={busy} onClick={() => onEnd()}>
        散枱
      </button>
    )}
    {canLeaveNow && (
      <>
        <button type="button" className="big-two-pill" disabled={busy} onClick={() => onTopUp()}>
          加錢
        </button>
        <button type="button" className="big-two-pill" disabled={busy} onClick={() => onLeave()}>
          落枱（帶走 {formatCoins(stack)} 金幣）
        </button>
      </>
    )}
  </div>
)

const ControlHints = ({
  host,
  liveGame,
  paused,
  canLeaveNow,
  startable,
  issue,
}: {
  host: boolean
  liveGame: boolean
  paused: boolean
  canLeaveNow: boolean
  startable: boolean
  issue: string | null
}) => (
  <>
    {host && !liveGame && !paused && !startable && <p className="big-two-hint">{issue}</p>}
    {!canLeaveNow && paused && <p className="big-two-hint">牌局暫停緊，等玩家返嚟。</p>}
    {!host && !liveGame && <p className="big-two-hint">等緊枱主開局。</p>}
  </>
)

const ControlsPanel = ({
  table,
  seat,
  host,
  liveGame,
  canEnd,
  paused,
  busy,
  canLeaveNow,
  startable,
  issue,
  coins,
  topUp,
  onStart,
  onEnd,
  onLeave,
  onOpenTopUp,
  onCloseTopUp,
  onTopUp,
}: {
  table: TableState
  seat: Seat | null
  host: boolean
  liveGame: boolean
  canEnd: boolean
  paused: boolean
  busy: boolean
  canLeaveNow: boolean
  startable: boolean
  issue: string | null
  coins: number | null | undefined
  topUp: boolean
  onStart(): void
  onEnd(): void
  onLeave(): void
  onOpenTopUp(): void
  onCloseTopUp(): void
  onTopUp(amount: number): void
}) => {
  if (!seat) return null
  return (
    <section className="big-two-controls" aria-label="牌枱操作">
      <ControlButtons
        host={host}
        liveGame={liveGame}
        canEnd={canEnd}
        canLeaveNow={canLeaveNow}
        busy={busy}
        startable={startable}
        paused={paused}
        stack={seat.stack}
        onStart={onStart}
        onEnd={onEnd}
        onTopUp={onOpenTopUp}
        onLeave={onLeave}
      />
      <ControlHints
        host={host}
        liveGame={liveGame}
        paused={paused}
        canLeaveNow={canLeaveNow}
        startable={startable}
        issue={issue}
      />
      {topUp && canLeaveNow && (
        <TopUpForm
          table={table}
          seat={seat}
          coins={coins}
          busy={busy}
          onSubmit={onTopUp}
          onCancel={onCloseTopUp}
        />
      )}
    </section>
  )
}

const WaitingHint = ({ seat, table }: { seat: Seat | null; table: TableState }) => {
  if (!seat || hasOpenGame(table) || table.game) return null
  return (
    <p className="big-two-hint">
      有 {MIN_SEATS} 至 {MAX_SEATS} 位玩家坐低而且夠錢，枱主就可以開局。
    </p>
  )
}

export {
  ControlButtons,
  ControlHints,
  ControlsPanel,
  HandSection,
  SeatPicker,
  SeatsList,
  WaitingHint,
}

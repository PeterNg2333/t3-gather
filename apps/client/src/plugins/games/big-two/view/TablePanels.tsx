import { MAX_SEATS } from '@/plugins/games/big-two/model/constants.ts'
import { hasOpenGame } from '@/plugins/games/big-two/model/table.reducer.ts'
import type { Game, Seat, TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import type { TableView } from '@/plugins/games/big-two/session/table-session.service.ts'
import { statusLine } from './big-two-view.helper.ts'
import { BuyInForm } from './BuyInForm.tsx'
import { Hand } from './Hand.tsx'
import { SeatBadge } from './SeatBadge.tsx'
import { TopUpForm } from './TopUpForm.tsx'

const canSitAt = (seatIndex: number, sitAt: number | null, seat: Seat | null, paused: boolean) =>
  seatIndex < 0 && sitAt === null && seat === null && !paused

const SeatsPanel = ({
  table,
  uid,
  seatIndex,
  sitAt,
  paused,
  coins,
  busy,
  onPick,
  onCancelPick,
  onSit,
}: {
  table: TableState
  uid: string
  seatIndex: number
  sitAt: number | null
  paused: boolean
  coins: number | null | undefined
  busy: boolean
  onPick(index: number): void
  onCancelPick(): void
  onSit(seatNumber: number, buyIn: number): void
}) => {
  const selectedSeat = sitAt !== null && table.seats[sitAt] === null ? sitAt : null
  return (
    <>
      <ul className="big-two-seats" aria-label="Seats">
        {table.seats.map((current, index) => (
          <SeatBadge
            key={index}
            index={index}
            seat={current}
            table={table}
            isMe={current?.uid === uid}
            canSit={canSitAt(seatIndex, sitAt, current, paused)}
            onSit={() => onPick(index)}
          />
        ))}
      </ul>
      {seatIndex < 0 && selectedSeat !== null && (
        <BuyInForm
          key={selectedSeat}
          pointValue={table.pointValue}
          options={table.options}
          coins={coins}
          busy={busy}
          label={`Sit in seat ${selectedSeat + 1}`}
          onSubmit={(buyIn) => onSit(selectedSeat, buyIn)}
          onCancel={onCancelPick}
        />
      )}
      {seatIndex < 0 && sitAt === null && (
        <p className="big-two-hint">
          Choose an empty seat to join. You can watch without sitting down.
        </p>
      )}
    </>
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

const GamePhaseNotice = ({
  table,
  seat,
  game,
}: {
  table: TableState
  seat: Seat | null
  game: Game | null
}) => {
  const show = seat !== null && game !== null && game.phase !== 'play' && game.phase !== 'done'
  if (!show) return null
  return (
    <p className="big-two-notice" role="status">
      {statusLine(table)}
    </p>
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
  <div className="big-two-row">
    {host && !liveGame && (
      <button type="button" disabled={busy || !startable || paused} onClick={() => onStart()}>
        Start game
      </button>
    )}
    {host && canEnd && (
      <button type="button" disabled={busy} onClick={() => onEnd()}>
        End room
      </button>
    )}
    {canLeaveNow && (
      <>
        <button type="button" disabled={busy} onClick={() => onTopUp()}>
          Top up
        </button>
        <button type="button" disabled={busy} onClick={() => onLeave()}>
          Leave and cash out {stack} coins
        </button>
      </>
    )}
  </div>
)

const ControlHints = ({
  table,
  host,
  liveGame,
  paused,
  canLeaveNow,
  startable,
  issue,
}: {
  table: TableState
  host: boolean
  liveGame: boolean
  paused: boolean
  canLeaveNow: boolean
  startable: boolean
  issue: string | null
}) => (
  <>
    {host && !liveGame && !paused && !startable && <p className="big-two-hint">{issue}</p>}
    {!canLeaveNow && (
      <p className="big-two-hint">
        {paused
          ? 'The game is paused. Wait for the player to return.'
          : 'Top up and leave are available between games.'}
      </p>
    )}
    {!host && !liveGame && table.seats.filter((entry) => entry !== null).length < MAX_SEATS && (
      <p className="big-two-hint">Waiting for the host to start the game.</p>
    )}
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
    <section className="big-two-panel" aria-label="Table controls">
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
        table={table}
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
      The host starts the game when {MAX_SEATS} players are seated with enough coins.
    </p>
  )
}

export {
  ControlButtons,
  ControlHints,
  ControlsPanel,
  GamePhaseNotice,
  HandSection,
  SeatsPanel,
  WaitingHint,
}

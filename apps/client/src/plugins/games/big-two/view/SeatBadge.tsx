import type { Game, GameResult, Seat, TableState } from '@/plugins/games/big-two/model/table.dto.ts'

interface SeatBadgeProps {
  index: number
  seat: Seat | null
  table: TableState
  isMe: boolean
  canSit: boolean
  onSit(): void
}

const gameActive = (game: Game | null) => game !== null && game.phase !== 'done'

const gamePlaying = (game: Game | null) => game?.phase === 'play'

const seatResult = (game: Game | null, uid: string): GameResult | undefined =>
  game?.phase === 'done' ? game.results.find((entry) => entry.uid === uid) : undefined

const seatView = (table: TableState, seat: Seat, index: number) => {
  const game = table.game
  const player = game?.players.find((entry) => entry.seat === index)
  const active = gameActive(game)
  return {
    player,
    active,
    acting: gamePlaying(game) && game?.toAct === index,
    dropped: table.pause?.dropped.includes(seat.uid) ?? false,
    passed: gamePlaying(game) && Boolean(game?.passedThisRound.includes(seat.uid)),
    lastCard: active && player?.cardCount === 1,
    leader: gamePlaying(game) && game?.leader === index,
    result: seatResult(game, seat.uid),
  }
}

const roleText = (index: number, table: TableState, seat: Seat, leader: boolean) =>
  [
    index === 0 ? 'Host' : '',
    leader ? 'Leader' : '',
    table.lastWinner === seat.uid ? 'Last winner' : '',
  ]
    .filter(Boolean)
    .join(' · ')

const statusText = (state: ReturnType<typeof seatView>) =>
  [
    state.lastCard ? 'Last Card 報到' : '',
    state.passed ? 'Passed' : '',
    state.dropped ? 'Dropped' : '',
  ]
    .filter(Boolean)
    .join(' · ')

const EmptySeat = ({ index, canSit, onSit }: { index: number; canSit: boolean; onSit(): void }) => (
  <li className="big-two-seat big-two-seat-empty">
    <span className="big-two-hint">Seat {index + 1}</span>
    {canSit && (
      <button type="button" onClick={onSit}>
        Sit here
      </button>
    )}
  </li>
)

const SeatResult = ({ result }: { result: GameResult }) => (
  <span className={result.coins > 0 ? 'big-two-win' : 'big-two-hint'}>
    {result.coins > 0 ? `+${result.coins} coins · ` : ''}
    {result.cardsLeft} cards · {result.points} pts
  </span>
)

const OccupiedSeat = ({
  index,
  seat,
  table,
  isMe,
}: {
  index: number
  seat: Seat
  table: TableState
  isMe: boolean
}) => {
  const state = seatView(table, seat, index)
  const classes = [
    'big-two-seat',
    state.acting ? 'big-two-seat-acting' : '',
    isMe ? 'big-two-seat-me' : '',
    state.dropped ? 'big-two-seat-dropped' : '',
  ]
  return (
    <li
      className={classes.filter(Boolean).join(' ')}
      aria-current={state.acting ? 'true' : undefined}
    >
      <span className="big-two-seat-name">
        {seat.name}
        {isMe ? ' (you)' : ''}
      </span>
      <span className="big-two-seat-role">{roleText(index, table, seat, state.leader)}</span>
      <span>{seat.stack} coins</span>
      {state.player && state.active && <span>{state.player.cardCount} cards</span>}
      <span className="big-two-seat-status">{statusText(state)}</span>
      {state.result && <SeatResult result={state.result} />}
    </li>
  )
}

const SeatBadge = ({ index, seat, table, isMe, canSit, onSit }: SeatBadgeProps) => {
  if (!seat) return <EmptySeat index={index} canSit={canSit} onSit={onSit} />
  return <OccupiedSeat index={index} seat={seat} table={table} isMe={isMe} />
}

export { SeatBadge }

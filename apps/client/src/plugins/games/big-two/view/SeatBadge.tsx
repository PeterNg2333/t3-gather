import { useState } from 'react'
import { formatCoins } from '@/plugins/games/big-two/model/coins.helper.ts'
import { comboName, classify } from '@/plugins/games/big-two/model/combo.helper.ts'
import type { Game, GameResult, Seat, TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import { initialOf } from './big-two-view.helper.ts'
import { PlayingCard } from './PlayingCard.tsx'
import type { TrailEntry } from './round-trail.helper.ts'
import type { SeatPosition } from './seat-layout.helper.ts'

interface SeatBadgeProps {
  index: number
  position: SeatPosition
  seat: Seat | null
  table: TableState
  trail: TrailEntry | undefined
  isMe: boolean
  canSit: boolean
  clock: number
  onSit(): void
}

const MAX_BACKS = 6

const gameActive = (game: Game | null) => game !== null && game.phase !== 'done'

const gamePlaying = (game: Game | null) => game?.phase === 'play'

const seatResult = (game: Game | null, uid: string): GameResult | undefined =>
  game?.phase === 'done' ? game.results.find((entry) => entry.uid === uid) : undefined

const seatView = (table: TableState, seat: Seat, index: number) => {
  const game = table.game
  const at = game ? game.players.findIndex((entry) => entry.seat === index) : -1
  const player = at >= 0 ? game?.players[at] : undefined
  const active = gameActive(game)
  return {
    player,
    active,
    acting: at >= 0 && gamePlaying(game) && game?.toAct === at,
    dropped: table.pause?.dropped.includes(seat.uid) ?? false,
    lastCard: active && player?.cardCount === 1,
    leader: at >= 0 && gamePlaying(game) && game?.leader === at,
    result: seatResult(game, seat.uid),
  }
}

const roleText = (index: number, table: TableState, seat: Seat, leader: boolean) =>
  [index === 0 ? '枱主' : '', leader ? '話事' : '', table.lastWinner === seat.uid ? '上局贏家' : '']
    .filter(Boolean)
    .join(' · ')

const TurnRing = ({
  deadline,
  clock,
  paused,
}: {
  deadline: number
  clock: number
  paused: boolean
}) => {
  const [remaining] = useState(() => Math.max(0, deadline - clock))
  return (
    <span
      className="big-two-turn-ring"
      aria-hidden="true"
      style={{
        animationDuration: `${remaining}ms`,
        animationPlayState: paused ? 'paused' : 'running',
      }}
    />
  )
}

const EmptySeat = ({
  index,
  position,
  canSit,
  onSit,
}: {
  index: number
  position: SeatPosition
  canSit: boolean
  onSit(): void
}) => (
  <li className="big-two-seat big-two-seat-empty" data-pos={position}>
    <span className="big-two-avatar big-two-avatar-empty" aria-hidden="true">
      +
    </span>
    <span className="big-two-seat-info">
      <span className="big-two-hint">{index + 1} 號位</span>
      {canSit && (
        <button type="button" className="big-two-pill big-two-pill-small" onClick={onSit}>
          坐低
        </button>
      )}
    </span>
  </li>
)

const SeatResult = ({ result }: { result: GameResult }) => (
  <span className={result.coins > 0 ? 'big-two-win' : 'big-two-seat-meta'}>
    {result.coins > 0 ? `+${formatCoins(result.coins)} 金幣 · ` : ''}剩 {result.cardsLeft} 張 ·{' '}
    {result.points} 分
  </span>
)

const SeatTrail = ({ trail, table }: { trail: TrailEntry | undefined; table: TableState }) => {
  if (!trail) return null
  if (trail.kind === 'pass') {
    return <span className="big-two-stamp">PASS</span>
  }
  const combo = classify(trail.cards, table.options)
  return (
    <span className="big-two-trail">
      <span className="big-two-sr">上一手：{combo ? comboName(combo) : '牌'}</span>
      {trail.cards.map((card) => (
        <PlayingCard key={card} card={card} size="sm" decorative />
      ))}
    </span>
  )
}

const CardCount = ({ count, isMe }: { count: number; isMe: boolean }) => (
  <span className="big-two-count">
    {!isMe && (
      <span className="big-two-backs" aria-hidden="true">
        {Array.from({ length: Math.min(count, MAX_BACKS) }, (_, slot) => (
          <PlayingCard key={slot} card={null} size="sm" decorative />
        ))}
      </span>
    )}
    <span className="big-two-count-tile">{count}</span>
    <span className="big-two-sr">張牌</span>
  </span>
)

const OccupiedSeat = ({
  index,
  position,
  seat,
  table,
  trail,
  isMe,
  clock,
}: Omit<SeatBadgeProps, 'seat' | 'canSit' | 'onSit'> & { seat: Seat }) => {
  const state = seatView(table, seat, index)
  const role = roleText(index, table, seat, state.leader)
  const classes = [
    'big-two-seat',
    state.acting ? 'big-two-seat-acting' : '',
    isMe ? 'big-two-seat-me' : '',
    state.dropped ? 'big-two-seat-dropped' : '',
  ]
  return (
    <li
      className={classes.filter(Boolean).join(' ')}
      data-pos={position}
      aria-current={state.acting ? 'true' : undefined}
    >
      <span className="big-two-avatar" aria-hidden="true">
        {initialOf(seat.name)}
        {state.acting && table.game && (
          <TurnRing
            key={table.game.deadline}
            deadline={table.game.deadline}
            clock={clock}
            paused={table.pause !== null}
          />
        )}
      </span>
      {state.acting && <span className="big-two-pointer" aria-hidden="true" />}
      <span className="big-two-seat-info">
        <span className="big-two-seat-name">
          {seat.name}
          {isMe ? '（你）' : ''}
        </span>
        <span className="big-two-seat-stack">{formatCoins(seat.stack)} 金幣</span>
        {role && <span className="big-two-seat-meta">{role}</span>}
        {state.lastCard && <span className="big-two-badge">Last Card</span>}
        {state.dropped && <span className="big-two-badge big-two-badge-warn">斷線</span>}
        {state.result && <SeatResult result={state.result} />}
      </span>
      {state.player && state.active && <CardCount count={state.player.cardCount} isMe={isMe} />}
      <SeatTrail trail={trail} table={table} />
    </li>
  )
}

const SeatBadge = ({ seat, canSit, onSit, ...rest }: SeatBadgeProps) => {
  if (!seat) {
    return <EmptySeat index={rest.index} position={rest.position} canSit={canSit} onSit={onSit} />
  }
  return <OccupiedSeat seat={seat} {...rest} />
}

export { SeatBadge }

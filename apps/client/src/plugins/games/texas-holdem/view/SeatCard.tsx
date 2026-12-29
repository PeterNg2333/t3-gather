import type { Hand, HandPlayer, Seat } from '@/plugins/games/texas-holdem/model/table.dto.ts'
import { lastActionText } from './action-lines.helper.ts'
import { PlayingCard } from './PlayingCard.tsx'
import { initialOf, seatRole } from './table-view.helper.ts'

interface SeatCardProps {
  index: number
  position: number
  seat: Seat | null
  hand: Hand | null
  isMe: boolean
  myCards: number[] | null
  canSit: boolean
  onSit(): void
}

const seatStatus = (seat: Seat, player: HandPlayer | undefined, hand: Hand | null) => {
  if (!player) {
    if (seat.sittingOut) return 'Sitting out'
    return hand && hand.phase !== 'done' ? 'Next hand' : ''
  }
  if (player.allIn && !player.folded) return 'All in'
  return ''
}

const SeatFace = ({
  name,
  player,
  hand,
  isMe,
  myCards,
}: {
  name: string
  player: HandPlayer | undefined
  hand: Hand | null
  isMe: boolean
  myCards: number[] | null
}) => {
  if (!player || !hand || hand.phase === 'shuffle' || player.folded) {
    return (
      <span className="holdem-avatar" aria-hidden="true">
        {initialOf(name)}
      </span>
    )
  }
  const cards = player.hole ?? (isMe ? myCards : null)
  return (
    <span className="holdem-seat-cards">
      <PlayingCard card={cards?.[0] ?? null} small />
      <PlayingCard card={cards?.[1] ?? null} small />
    </span>
  )
}

const EmptySeat = ({
  place,
  index,
  canSit,
  onSit,
}: {
  place: string
  index: number
  canSit: boolean
  onSit(): void
}) => (
  <li className={`${place} holdem-seat-empty`}>
    <span className="holdem-avatar holdem-avatar-empty" aria-hidden="true">
      +
    </span>
    <span className="holdem-seat-info">
      <span className="holdem-hint">Seat {index + 1}</span>
      {canSit && (
        <button type="button" className="holdem-pill holdem-pill-small" onClick={onSit}>
          Sit here
        </button>
      )}
    </span>
  </li>
)

const SeatOutcome = ({ hand, player }: { hand: Hand | null; player: HandPlayer | undefined }) => {
  if (!hand || !player) return null
  if (hand.phase !== 'done') {
    const last = lastActionText(hand, player.uid)
    return last ? (
      <span className={`holdem-act-tag holdem-act-${last.kind}`}>{last.text}</span>
    ) : null
  }
  const result = hand.results.find((entry) => entry.uid === player.uid)
  if (!result) return null
  return (
    <span className={result.won > 0 ? 'holdem-win' : 'holdem-hint'}>
      {result.won > 0 ? `+${result.won} · ` : ''}
      {result.label}
    </span>
  )
}

const seatClasses = (
  place: string,
  hand: Hand | null,
  player: HandPlayer | undefined,
  isMe: boolean,
) => {
  const acting =
    hand?.phase === 'betting' && hand.toAct !== null && hand.players[hand.toAct] === player
  const won =
    hand?.phase === 'done' &&
    hand.results.some((entry) => entry.uid === player?.uid && entry.won > 0)
  const classes = [
    place,
    acting ? 'holdem-seat-acting' : '',
    isMe ? 'holdem-seat-me' : '',
    player?.folded ? 'holdem-seat-folded' : '',
    won ? 'holdem-seat-won' : '',
  ]
  return { acting, className: classes.filter(Boolean).join(' ') }
}

const SeatCard = ({ index, position, seat, hand, isMe, myCards, canSit, onSit }: SeatCardProps) => {
  const place = `holdem-seat holdem-at-${position}`
  if (!seat) return <EmptySeat place={place} index={index} canSit={canSit} onSit={onSit} />
  const player = hand?.players.find((current) => current.seat === index)
  const { acting, className } = seatClasses(place, hand, player, isMe)
  const role = seatRole(hand, index)
  return (
    <li className={className} aria-current={acting ? 'true' : undefined}>
      <span className="holdem-pod">
        <SeatFace name={seat.name} player={player} hand={hand} isMe={isMe} myCards={myCards} />
        <span className="holdem-seat-info">
          <span className="holdem-seat-name">
            {seat.name}
            {isMe ? ' (you)' : ''}
          </span>
          <span className="holdem-seat-stack">{seat.stack} chips</span>
          <span className="holdem-seat-status">{seatStatus(seat, player, hand)}</span>
        </span>
        {role && <span className="holdem-seat-role">{role}</span>}
      </span>
      <SeatOutcome hand={hand} player={player} />
    </li>
  )
}

export { SeatCard }

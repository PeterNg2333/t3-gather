import type { Hand, HandPlayer, Seat } from '@/plugins/games/texas-holdem/model/table.dto.ts'
import { PlayingCard } from './PlayingCard.tsx'
import { seatRole } from './table-view.helper.ts'

interface SeatCardProps {
  index: number
  seat: Seat | null
  hand: Hand | null
  isMe: boolean
  myCards: number[] | null
  canSit: boolean
  onSit(): void
}

const seatStatus = (seat: Seat, player: HandPlayer | undefined, hand: Hand | null) => {
  if (!player)
    return seat.sittingOut ? 'Sitting out' : hand && hand.phase !== 'done' ? 'Next hand' : ''
  if (player.folded) return 'Folded'
  if (player.allIn) return 'All in'
  return ''
}

const SeatCards = ({
  player,
  hand,
  isMe,
  myCards,
}: {
  player: HandPlayer | undefined
  hand: Hand | null
  isMe: boolean
  myCards: number[] | null
}) => {
  if (!player || !hand || hand.phase === 'shuffle' || player.folded) return null
  const cards = player.hole ?? (isMe ? myCards : null)
  return (
    <span className="holdem-seat-cards">
      <PlayingCard card={cards?.[0] ?? null} small />
      <PlayingCard card={cards?.[1] ?? null} small />
    </span>
  )
}

const SeatCard = ({ index, seat, hand, isMe, myCards, canSit, onSit }: SeatCardProps) => {
  if (!seat) {
    return (
      <li className="holdem-seat holdem-seat-empty">
        <span className="holdem-hint">Seat {index + 1}</span>
        {canSit && (
          <button type="button" onClick={onSit}>
            Sit here
          </button>
        )}
      </li>
    )
  }
  const player = hand?.players.find((current) => current.seat === index)
  const acting =
    hand?.phase === 'betting' && hand.toAct !== null && hand.players[hand.toAct] === player
  const result =
    hand?.phase === 'done' ? hand.results.find((entry) => entry.uid === seat.uid) : undefined
  const classes = ['holdem-seat', acting ? 'holdem-seat-acting' : '', isMe ? 'holdem-seat-me' : '']
  return (
    <li className={classes.filter(Boolean).join(' ')} aria-current={acting ? 'true' : undefined}>
      <span className="holdem-seat-name">
        {seat.name}
        {isMe ? ' (you)' : ''}
      </span>
      <span className="holdem-seat-role">{seatRole(hand, index)}</span>
      <span>{seat.stack} chips</span>
      {player && player.bet > 0 && hand?.phase !== 'done' && <span>Bet {player.bet}</span>}
      <span className="holdem-seat-status">{seatStatus(seat, player, hand)}</span>
      <SeatCards player={player} hand={hand} isMe={isMe} myCards={myCards} />
      {result && (
        <span className={result.won > 0 ? 'holdem-win' : 'holdem-hint'}>
          {result.won > 0 ? `+${result.won} · ` : ''}
          {result.label}
        </span>
      )}
    </li>
  )
}

export { SeatCard }

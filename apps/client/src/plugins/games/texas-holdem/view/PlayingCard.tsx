import {
  RANK_LABELS,
  SUITS,
  cardName,
  rankOf,
  suitOf,
} from '@/plugins/games/texas-holdem/model/cards.catalog.ts'

const PlayingCard = ({ card, small = false }: { card: number | null; small?: boolean }) => {
  const size = small ? ' holdem-card-small' : ''
  if (card === null) {
    return (
      <span className={`holdem-card holdem-card-back${size}`} role="img" aria-label="Hidden card" />
    )
  }
  const suit = SUITS[suitOf(card)]
  return (
    <span
      className={`holdem-card${suit.red ? ' holdem-card-red' : ''}${size}`}
      role="img"
      aria-label={cardName(card)}
    >
      <span aria-hidden="true">{RANK_LABELS[rankOf(card)]}</span>
      <span aria-hidden="true">{suit.symbol}</span>
    </span>
  )
}

export { PlayingCard }

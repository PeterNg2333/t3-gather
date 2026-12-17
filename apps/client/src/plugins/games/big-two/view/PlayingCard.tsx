import {
  RANK_LABELS,
  SUITS,
  cardName,
  rankOf,
  suitOf,
} from '@/plugins/games/big-two/model/cards.catalog.ts'

const PlayingCard = ({
  card,
  small = false,
  selected = false,
}: {
  card: number | null
  small?: boolean
  selected?: boolean
}) => {
  const size = small ? ' big-two-card-small' : ''
  if (card === null) {
    return (
      <span
        className={`big-two-card big-two-card-back${size}`}
        role="img"
        aria-label="Hidden card"
      />
    )
  }
  const suit = SUITS[suitOf(card)]
  return (
    <span
      className={`big-two-card${suit.red ? ' big-two-card-red' : ''}${size}${selected ? ' big-two-card-selected' : ''}`}
      role="img"
      aria-label={cardName(card)}
    >
      <span aria-hidden="true">{RANK_LABELS[rankOf(card)]}</span>
      <span aria-hidden="true">{suit.symbol}</span>
    </span>
  )
}

export { PlayingCard }

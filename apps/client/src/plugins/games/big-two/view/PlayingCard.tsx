import { memo } from 'react'
import {
  RANK_LABELS,
  SUITS,
  cardName,
  rankOf,
  suitOf,
} from '@/plugins/games/big-two/model/cards.catalog.ts'

type CardSize = 'sm' | 'md' | 'lg'

interface PlayingCardProps {
  card: number | null
  size?: CardSize
  selected?: boolean
  decorative?: boolean
}

const PlayingCard = memo(function PlayingCard({
  card,
  size = 'md',
  selected = false,
  decorative = false,
}: PlayingCardProps) {
  const a11y = decorative
    ? ({ 'aria-hidden': true } as const)
    : ({ role: 'img', 'aria-label': card === null ? '蓋住嘅牌' : cardName(card) } as const)
  if (card === null) {
    return <span className={`big-two-card big-two-card-${size} big-two-card-back`} {...a11y} />
  }
  const suit = SUITS[suitOf(card)]
  const rank = RANK_LABELS[rankOf(card)]
  const classes = [
    'big-two-card',
    `big-two-card-${size}`,
    suit.red ? 'big-two-card-red' : '',
    selected ? 'big-two-card-selected' : '',
  ]
  return (
    <span className={classes.filter(Boolean).join(' ')} {...a11y}>
      <span className="big-two-card-index" aria-hidden="true">
        <span className="big-two-card-rank">{rank}</span>
        <span className="big-two-card-suit">{suit.symbol}</span>
      </span>
      <span className="big-two-card-pip" aria-hidden="true">
        {suit.symbol}
      </span>
    </span>
  )
})

export { PlayingCard }
export type { CardSize }

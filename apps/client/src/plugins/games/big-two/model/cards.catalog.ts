const RANK_LABELS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'] as const
const RANK_NAMES = [
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Jack',
  'Queen',
  'King',
  'Ace',
  'Two',
] as const
const SUITS = [
  { symbol: '♦', name: 'diamonds', red: true, term: '階磚' },
  { symbol: '♣', name: 'clubs', red: false, term: '梅花' },
  { symbol: '♥', name: 'hearts', red: true, term: '紅心' },
  { symbol: '♠', name: 'spades', red: false, term: '葵扇' },
] as const
const DIAMOND3 = 0
const SPADE2 = 51

const rankOf = (card: number) => Math.floor(card / 4)
const suitOf = (card: number) => card % 4
const cardValue = (card: number) => card
const cardLabel = (card: number) => `${RANK_LABELS[rankOf(card)]}${SUITS[suitOf(card)].symbol}`
const cardName = (card: number) => `${RANK_NAMES[rankOf(card)]} of ${SUITS[suitOf(card)].name}`

export {
  DIAMOND3,
  RANK_LABELS,
  RANK_NAMES,
  SPADE2,
  SUITS,
  cardLabel,
  cardName,
  cardValue,
  rankOf,
  suitOf,
}

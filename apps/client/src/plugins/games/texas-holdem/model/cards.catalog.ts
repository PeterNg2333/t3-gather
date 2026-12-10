const RANK_LABELS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'] as const
const RANK_NAMES = [
  'Two',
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
] as const
const SUITS = [
  { symbol: '♣', name: 'clubs', red: false },
  { symbol: '♦', name: 'diamonds', red: true },
  { symbol: '♥', name: 'hearts', red: true },
  { symbol: '♠', name: 'spades', red: false },
] as const
const CATEGORY_NAMES = [
  'High card',
  'One pair',
  'Two pair',
  'Three of a kind',
  'Straight',
  'Flush',
  'Full house',
  'Four of a kind',
  'Straight flush',
] as const

const rankOf = (card: number) => Math.floor(card / 4)
const suitOf = (card: number) => card % 4

const cardLabel = (card: number) => `${RANK_LABELS[rankOf(card)]}${SUITS[suitOf(card)].symbol}`
const cardName = (card: number) => `${RANK_NAMES[rankOf(card)]} of ${SUITS[suitOf(card)].name}`

export { CATEGORY_NAMES, RANK_LABELS, RANK_NAMES, SUITS, cardLabel, cardName, rankOf, suitOf }

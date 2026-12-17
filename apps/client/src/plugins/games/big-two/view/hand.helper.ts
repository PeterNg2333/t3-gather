import { cardValue } from '@/plugins/games/big-two/model/cards.catalog.ts'
import {
  canPass,
  checkPlayError,
  isTurn,
  legalPlays,
} from '@/plugins/games/big-two/model/rules.helper.ts'
import type { BigTwoOptions, Game } from '@/plugins/games/big-two/model/table.dto.ts'

interface HandViewInput {
  cards: number[]
  game: Game
  options: BigTwoOptions
  uid: string
  selected: ReadonlySet<number>
  locked: boolean
  highFirst: boolean
}

const NO_CARDS: ReadonlySet<number> = new Set<number>()

const sortCards = (cards: readonly number[], highFirst: boolean) =>
  [...cards].sort((left, right) =>
    highFirst ? cardValue(right) - cardValue(left) : cardValue(left) - cardValue(right),
  )

const toggleCard = (selected: ReadonlySet<number>, card: number) => {
  const next = new Set(selected)
  if (next.has(card)) next.delete(card)
  else next.add(card)
  return next
}

const hintFor = (
  game: Game,
  options: BigTwoOptions,
  uid: string,
  cards: number[],
): { selected: Set<number>; note: string } => {
  const first = legalPlays(game, options, uid, cards)[0]
  if (!first) {
    return {
      selected: new Set<number>(),
      note: canPass(game, uid) ? 'No legal play. Pass.' : 'No legal play.',
    }
  }
  return { selected: new Set(first), note: '' }
}

const handView = ({ cards, game, options, uid, selected, locked, highFirst }: HandViewInput) => {
  const chosen = [...selected]
  const turn = isTurn(game, uid)
  const editable = turn && !locked
  const playable = editable && chosen.length > 0
  const error = playable ? checkPlayError(game, options, uid, chosen, cards) : null
  const canPassNow = editable && canPass(game, uid)
  return {
    sorted: sortCards(cards, highFirst),
    chosen,
    turn,
    editable,
    playable,
    error,
    canPassNow,
  }
}

export { NO_CARDS, handView, hintFor, sortCards, toggleCard }

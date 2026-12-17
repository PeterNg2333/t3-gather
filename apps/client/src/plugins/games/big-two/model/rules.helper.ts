import { DIAMOND3, SPADE2, cardValue } from './cards.catalog.ts'
import { beats, classify, compareCombos } from './combo.helper.ts'
import type { BigTwoOptions, Combo, Game } from './table.dto.ts'

interface AutoMove {
  kind: 'play' | 'pass'
  cards: number[]
}

const playerIndex = (game: Game, uid: string) =>
  game.players.findIndex((player) => player.uid === uid)

const nextIndex = (game: Game, index: number, options: BigTwoOptions) => {
  const step = options.direction === 'cw' ? -1 : 1
  return (index + step + game.players.length) % game.players.length
}

const isTurn = (game: Game, uid: string) =>
  game.phase === 'play' && game.toAct !== null && game.players[game.toAct]?.uid === uid

const highestSingle = (cards: readonly number[]) =>
  cards.reduce((best, card) => (card > best ? card : best), -1)

const firstPlayMustLeadDiamond3 = (game: Game) => game.firstPlay && game.mustIncludeDiamond3

const firstPlayNeedsDiamond3 = (game: Game, cards: readonly number[]) =>
  firstPlayMustLeadDiamond3(game) && !cards.includes(DIAMOND3)

const passLocksPlayer = (game: Game, options: BigTwoOptions, uid: string) =>
  options.passLocksRound && game.passedThisRound.includes(uid)

const beatsTop = (game: Game, combo: Combo) => {
  const top = game.topPlay
  if (!top) return true
  return combo.size === top.combo.size && beats(combo, top.combo)
}

const topPlayError = (game: Game, combo: Combo): Error | null => {
  const top = game.topPlay
  if (!top) return null
  if (combo.size !== top.combo.size) return new Error(`You must play ${top.combo.size} cards.`)
  if (!beats(combo, top.combo)) return new Error('That play does not beat the top play.')
  return null
}

const spade2FinishBlocked = (
  game: Game,
  options: BigTwoOptions,
  index: number,
  cards: readonly number[],
  combo: Combo,
) => {
  if (!options.noFinishOnSpade2 || combo.size !== 1 || cards[0] !== SPADE2) return false
  return game.players[index]?.cardCount === cards.length
}

const lastCardBlocked = (
  game: Game,
  options: BigTwoOptions,
  index: number,
  cards: readonly number[],
  combo: Combo,
  hand?: readonly number[],
) => {
  if (options.lastCardMode !== 'block' || combo.size !== 1 || !hand) return false
  const next = game.players[nextIndex(game, index, options)]
  return next.cardCount === 1 && cards[0] !== highestSingle(hand)
}

const canPlay = (
  game: Game,
  options: BigTwoOptions,
  uid: string,
  cards: readonly number[],
  hand?: readonly number[],
): boolean => {
  if (!isTurn(game, uid)) return false
  const index = playerIndex(game, uid)
  const combo = classify(cards, options)
  if (index < 0 || !combo) return false
  if (firstPlayNeedsDiamond3(game, cards)) return false
  if (!beatsTop(game, combo)) return false
  if (passLocksPlayer(game, options, uid)) return false
  if (spade2FinishBlocked(game, options, index, cards, combo)) return false
  if (lastCardBlocked(game, options, index, cards, combo, hand)) return false
  return true
}

const canPass = (game: Game, uid: string): boolean => isTurn(game, uid) && game.topPlay !== null

const checkPlayError = (
  game: Game,
  options: BigTwoOptions,
  uid: string,
  cards: readonly number[],
  hand: readonly number[],
): Error | null => {
  if (!isTurn(game, uid)) return new Error('It is not your turn.')
  if (!cards.every((card) => hand.includes(card))) return new Error('You do not hold those cards.')
  const index = playerIndex(game, uid)
  const combo = classify(cards, options)
  if (!combo) return new Error('That is not a legal play.')
  if (cards.length === 0) return new Error('Select cards to play.')
  if (firstPlayNeedsDiamond3(game, cards)) return new Error('The first play must include ♦3.')
  const topError = topPlayError(game, combo)
  if (topError) return topError
  if (passLocksPlayer(game, options, uid)) return new Error('You passed this round.')
  if (spade2FinishBlocked(game, options, index, cards, combo)) {
    return new Error('You cannot finish on a single ♠2.')
  }
  if (lastCardBlocked(game, options, index, cards, combo, hand)) {
    return new Error('The next player has Last Card. Play your biggest single.')
  }
  return null
}

const chooseAutoMove = (
  game: Game,
  options: BigTwoOptions,
  uid: string,
  hand: readonly number[],
): AutoMove => {
  if (canPass(game, uid)) return { kind: 'pass', cards: [] }
  if (firstPlayMustLeadDiamond3(game) && hand.includes(DIAMOND3)) {
    return { kind: 'play', cards: [DIAMOND3] }
  }
  const index = playerIndex(game, uid)
  const next = index < 0 ? null : game.players[nextIndex(game, index, options)]
  const sorted = [...hand].sort((left, right) => cardValue(left) - cardValue(right))
  if (options.lastCardMode !== 'off' && next?.cardCount === 1) {
    return { kind: 'play', cards: [sorted[sorted.length - 1]] }
  }
  return { kind: 'play', cards: [sorted[0]] }
}

const combinations = (cards: readonly number[], size: number): number[][] => {
  const result: number[][] = []
  const walk = (start: number, chosen: number[]) => {
    if (chosen.length === size) {
      result.push([...chosen])
      return
    }
    for (let index = start; index < cards.length; index += 1) {
      chosen.push(cards[index])
      walk(index + 1, chosen)
      chosen.pop()
    }
  }
  walk(0, [])
  return result
}

const legalPlays = (
  game: Game,
  options: BigTwoOptions,
  uid: string,
  hand: readonly number[],
): number[][] => {
  if (!isTurn(game, uid)) return []
  const sizes = game.topPlay ? [game.topPlay.combo.size] : [1, 2, 3, 5]
  const found: { cards: number[]; combo: Combo }[] = []
  for (const size of sizes) {
    for (const cards of combinations(hand, size)) {
      const combo = classify(cards, options)
      if (!combo) continue
      if (canPlay(game, options, uid, cards, hand)) found.push({ cards, combo })
    }
  }
  found.sort((left, right) => compareCombos(left.combo, right.combo))
  return found.map((entry) => entry.cards)
}

export {
  canPass,
  canPlay,
  checkPlayError,
  chooseAutoMove,
  highestSingle,
  isTurn,
  legalPlays,
  nextIndex,
  playerIndex,
}
export type { AutoMove }

import { classify } from './combo.helper.ts'
import { DECK_SIZE, HAND_SIZE, MAX_SEATS, TEXT_LIMITS, TIMING } from './constants.ts'
import {
  declareDiamond3,
  diamond3Required,
  initialDeck,
  locksDone,
  ownPositions,
  pendingStep,
  positionsToUnlock,
  readHand,
  shuffleDeck,
  unlockCards,
  type CryptoStep,
  type OwnCard,
} from './deal.reducer.ts'
import { applyKey, decodeCard, keyFromText, keyToText, unlockKey } from './deck-lock.helper.ts'
import { canPass, checkPlayError, chooseAutoMove, nextIndex, playerIndex } from './rules.helper.ts'
import { coverCoins, scoreGame } from './scoring.helper.ts'
import { StaleActionError, isActive, startIssue, withLog, type Actor } from './table.reducer.ts'
import type { Game, GameResult, TableState } from './table.dto.ts'

const opponentIndexes = (index: number) =>
  Array.from({ length: MAX_SEATS }, (_, at) => at).filter((at) => at !== index)

const startGame = (table: TableState | null, actor: Actor): TableState => {
  if (!isActive(table)) throw new Error('This room has ended.')
  if (table.hostUid !== actor.uid) throw new Error('Only the room host can start a game.')
  const issue = startIssue(table, actor.now)
  if (issue) throw new Error(issue)
  if (table.seats.some((seat) => seat === null)) throw new StaleActionError()
  const seats = table.seats
  const stacksBefore = seats.map((seat) => seat?.stack ?? 0)
  const players = seats.map((seat, index) => ({
    uid: seat?.uid ?? '',
    seat: index,
    cardCount: HAND_SIZE,
    autoMoves: 0,
  }))
  const no = table.gameNo + 1
  const game: Game = {
    no,
    phase: 'shuffle',
    players,
    deck: initialDeck(),
    shuffleTurn: 0,
    keys: {},
    diamond3Declared: {},
    diamond3Holder: null,
    toAct: null,
    leader: -1,
    topPlay: null,
    passesInRow: 0,
    passedThisRound: [],
    firstPlay: true,
    mustIncludeDiamond3: diamond3Required(table),
    missedHighest: null,
    deadline: actor.now + TIMING.cryptoTurnMs,
    plays: [],
    results: [],
    winner: null,
    summary: '',
    endedAt: null,
    stacksBefore,
  }
  return withLog(
    { ...table, gameNo: no, game: { ...game }, updatedAt: actor.now },
    `Game #${no} started.`,
  )
}

const finishGame = (
  table: TableState,
  game: Game,
  winnerIndex: number,
  now: number,
): TableState => {
  const winner = game.players[winnerIndex].uid
  const losers = game.players.map((player, at) => ({
    uid: player.uid,
    cardsLeft: at === winnerIndex ? 0 : player.cardCount,
  }))
  const results = scoreGame(winner, losers, table.options, table.pointValue)
  return {
    ...table,
    game: {
      ...game,
      phase: 'scoring',
      toAct: null,
      topPlay: null,
      winner,
      results,
      deadline: now + TIMING.cryptoTurnMs,
    },
    updatedAt: now,
  }
}

const validatePlay = (
  table: TableState,
  game: Game,
  actor: Actor,
  cards: readonly number[],
  positions: readonly number[],
  hand: readonly number[],
) => {
  const index = game.toAct
  if (index === null) throw new StaleActionError()
  const player = game.players[index]
  if (player.uid !== actor.uid) throw new StaleActionError()
  if (new Set(cards).size !== cards.length || new Set(positions).size !== positions.length) {
    throw new Error('Those cards are not valid.')
  }
  if (cards.length !== positions.length || positions.length === 0) {
    throw new Error('Those cards are not valid.')
  }
  const error = checkPlayError(game, table.options, actor.uid, cards, hand)
  if (error) throw error
  const start = index * HAND_SIZE
  const end = start + HAND_SIZE
  if (positions.some((position) => position < start || position >= end)) {
    throw new Error('Those cards are not in your hand.')
  }
  const combo = classify(cards, table.options)
  if (!combo) throw new Error('That is not a legal play.')
  return { index, player, combo }
}

const playCards = (
  table: TableState,
  actor: Actor,
  cards: readonly number[],
  positions: readonly number[],
  hand: readonly number[],
  auto = false,
): TableState => {
  const game = table.game
  if (!game || game.phase !== 'play' || table.pause || game.toAct === null) {
    throw new StaleActionError()
  }
  const { index, player, combo } = validatePlay(table, game, actor, cards, positions, hand)
  const updatedPlayer = {
    ...player,
    cardCount: player.cardCount - cards.length,
    autoMoves: auto ? player.autoMoves + 1 : 0,
  }
  const players = game.players.map((current, at) => (at === index ? updatedPlayer : current))
  const next: Game = {
    ...game,
    players,
    topPlay: { uid: actor.uid, cards: [...cards], positions: [...positions], combo },
    passesInRow: 0,
    firstPlay: false,
    plays: [...game.plays, { uid: actor.uid, cards: [...cards], positions: [...positions] }].slice(
      -TEXT_LIMITS.plays,
    ),
  }
  if (updatedPlayer.cardCount === 0) return finishGame(table, next, index, actor.now)
  const toAct = nextIndex(game, index, table.options)
  return {
    ...table,
    game: { ...next, toAct, deadline: actor.now + TIMING.turnMs },
    updatedAt: actor.now,
  }
}

const passTurn = (table: TableState, actor: Actor, auto = false): TableState => {
  const game = table.game
  if (!game || game.phase !== 'play' || table.pause || game.toAct === null) {
    throw new StaleActionError()
  }
  const index = game.toAct
  const player = game.players[index]
  if (player.uid !== actor.uid) throw new StaleActionError()
  if (!canPass(game, actor.uid)) throw new Error('You lead this round. You cannot pass.')
  const players = game.players.map((current, at) =>
    at === index ? { ...current, autoMoves: auto ? current.autoMoves + 1 : 0 } : current,
  )
  const plays = [...game.plays, { uid: actor.uid, cards: null, positions: null }].slice(
    -TEXT_LIMITS.plays,
  )
  const passesInRow = game.passesInRow + 1
  const passedThisRound = game.passedThisRound.includes(actor.uid)
    ? game.passedThisRound
    : [...game.passedThisRound, actor.uid]
  if (passesInRow >= MAX_SEATS - 1 && game.topPlay) {
    const leader = playerIndex(game, game.topPlay.uid)
    return {
      ...table,
      game: {
        ...game,
        players,
        plays,
        topPlay: null,
        passesInRow: 0,
        passedThisRound: [],
        leader,
        toAct: leader,
        deadline: actor.now + TIMING.turnMs,
      },
      updatedAt: actor.now,
    }
  }
  return {
    ...table,
    game: {
      ...game,
      players,
      plays,
      passesInRow,
      passedThisRound,
      toAct: nextIndex(game, index, table.options),
      deadline: actor.now + TIMING.turnMs,
    },
    updatedAt: actor.now,
  }
}

const applyAutoMove = (
  table: TableState,
  actor: Actor,
  ownHand: readonly OwnCard[],
): TableState => {
  const game = table.game
  if (!game || game.phase !== 'play' || game.toAct === null) throw new StaleActionError()
  if (actor.now < game.deadline) throw new StaleActionError()
  const index = game.toAct
  const player = game.players[index]
  if (player.uid !== actor.uid) throw new StaleActionError()
  const hand = ownHand.map((entry) => entry.card)
  const move = chooseAutoMove(game, table.options, actor.uid, hand)
  if (move.kind === 'pass') return passTurn(table, actor, true)
  const positions = move.cards.map((card) => {
    const found = ownHand.find((entry) => entry.card === card)
    if (!found) throw new Error('That card is not in your hand.')
    return found.position
  })
  return playCards(table, actor, move.cards, positions, hand, true)
}

const cancelVoid = (table: TableState, game: Game, now: number, reason: string): TableState => {
  const seats = table.seats.map((seat, index) =>
    seat ? { ...seat, stack: game.stacksBefore[index] ?? seat.stack } : seat,
  )
  const done: Game = {
    ...game,
    phase: 'done',
    deck: [],
    keys: {},
    diamond3Declared: {},
    toAct: null,
    topPlay: null,
    results: [],
    winner: null,
    summary: reason,
    endedAt: now,
    deadline: now,
  }
  return withLog({ ...table, seats, game: done, updatedAt: now }, `Game #${game.no}: ${reason}`)
}

const verifyPlay = (game: Game, play: Game['plays'][number]): string | null => {
  if (!play.cards || !play.positions || play.cards.length !== play.positions.length) return null
  const owner = playerIndex(game, play.uid)
  if (owner < 0) return play.uid
  const keyText = game.keys[play.uid]
  const key = keyText ? keyFromText(keyText) : null
  if (!key) return play.uid
  const inverse = unlockKey(key)
  for (let index = 0; index < play.cards.length; index += 1) {
    const position = play.positions[index]
    if (position < owner * HAND_SIZE || position >= (owner + 1) * HAND_SIZE) return play.uid
    const card = game.deck[position]
    if (!card) return play.uid
    try {
      if (decodeCard(applyKey(card.c, inverse)) !== play.cards[index]) return play.uid
    } catch {
      return play.uid
    }
  }
  return null
}

const verifyPlays = (game: Game): string | null => {
  if (game.deck.length !== DECK_SIZE) return 'deck'
  for (const play of game.plays) {
    const offender = verifyPlay(game, play)
    if (offender) return offender
  }
  return null
}

const settleSeats = (table: TableState, game: Game): TableState['seats'] =>
  table.seats.map((seat) => {
    if (!seat) return seat
    const result = game.results.find((entry) => entry.uid === seat.uid)
    return { ...seat, stack: seat.stack + (result?.coins ?? 0) }
  })

const settlementSummary = (table: TableState, game: Game): string => {
  const winnerSeat = table.seats.find((seat) => seat?.uid === game.winner)
  const parts = game.results
    .filter((result) => result.points > 0)
    .map((result) => `${result.cardsLeft} cards (${result.points})`)
  return `${winnerSeat?.name ?? 'A player'} wins game #${game.no}: ${parts.join(', ')}.`.slice(
    0,
    240,
  )
}

const settleGame = (table: TableState, game: Game, now: number): TableState => {
  const results: GameResult[] = game.results
  const seats = settleSeats(table, game)
  const summary = settlementSummary(table, game)
  const done: Game = {
    ...game,
    phase: 'done',
    deck: [],
    keys: {},
    diamond3Declared: {},
    results,
    summary,
    endedAt: now,
    deadline: now,
  }
  const past = {
    no: game.no,
    winnerUid: game.winner,
    results,
    endedAt: now,
    summary,
  }
  const next: TableState = {
    ...table,
    seats,
    lastWinner: game.winner,
    game: done,
    history: [...table.history, past].slice(-TEXT_LIMITS.history),
    updatedAt: now,
  }
  return withLog(next, `Game #${game.no}: ${summary}`)
}

const revealKey = (table: TableState, actor: Actor, key: bigint): TableState => {
  const game = table.game
  if (!game || game.phase !== 'scoring') throw new StaleActionError()
  if (!game.players.some((player) => player.uid === actor.uid)) throw new StaleActionError()
  if (actor.uid in game.keys) throw new StaleActionError()
  const keys = { ...game.keys, [actor.uid]: keyToText(key) }
  const next: Game = { ...game, keys }
  if (game.players.some((player) => !(player.uid in keys))) {
    return { ...table, game: next, updatedAt: actor.now }
  }
  const offender = verifyPlays(next)
  if (offender) {
    const seat = table.seats.find((entry) => entry?.uid === offender)
    return cancelVoid(
      table,
      next,
      actor.now,
      `Game cancelled: card check failed. ${seat?.name ?? 'A player'} voided.`,
    )
  }
  return settleGame(table, next, actor.now)
}

const expireCrypto = (table: TableState, actor: Actor): TableState => {
  const game = table.game
  if (!game || !['shuffle', 'deal', 'scoring'].includes(game.phase)) return table
  if (actor.now < game.deadline) return table
  return cancelVoid(table, game, actor.now, 'Game cancelled: card dealing timed out.')
}

const canStartGame = (table: TableState, now: number) => startIssue(table, now) === null

const minStackFor = (table: TableState) => coverCoins(table.pointValue, table.options)

export {
  applyAutoMove,
  canStartGame,
  cancelVoid,
  declareDiamond3,
  expireCrypto,
  locksDone,
  minStackFor,
  opponentIndexes,
  ownPositions,
  passTurn,
  pendingStep,
  playCards,
  positionsToUnlock,
  readHand,
  revealKey,
  settleGame,
  shuffleDeck,
  startGame,
  unlockCards,
}
export type { CryptoStep, OwnCard }

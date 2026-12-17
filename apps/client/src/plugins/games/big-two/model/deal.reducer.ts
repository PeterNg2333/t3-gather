import { DECK_SIZE, HAND_SIZE, MAX_SEATS, TIMING } from './constants.ts'
import { PLAIN_DECK, applyKey, decodeCard, isPermutation, unlockKey } from './deck-lock.helper.ts'
import { playerIndex } from './rules.helper.ts'
import { StaleActionError, type Actor } from './table.reducer.ts'
import type { Game, TableState } from './table.dto.ts'

type CryptoStep = 'shuffle' | 'unlock' | 'declare' | 'reveal'

interface OwnCard {
  card: number
  position: number
}

const ownPositions = (index: number) =>
  Array.from({ length: HAND_SIZE }, (_, offset) => index * HAND_SIZE + offset)

const positionsToUnlock = (game: Game, uid: string): number[] => {
  const index = playerIndex(game, uid)
  if (index < 0) return []
  const own = new Set(ownPositions(index))
  return game.deck.flatMap((card, position) =>
    !own.has(position) && card.locks.includes(uid) ? [position] : [],
  )
}

const locksDone = (game: Game) =>
  game.deck.length === DECK_SIZE &&
  game.deck.every((card, position) => {
    const owner = game.players[Math.floor(position / HAND_SIZE)]
    return card.locks.length === 1 && card.locks[0] === owner.uid
  })

const pendingStep = (table: TableState | null, uid: string): CryptoStep | null => {
  const game = table?.game
  if (!table || !game || game.phase === 'done' || table.pause) return null
  if (game.phase === 'shuffle') {
    return game.players[game.shuffleTurn]?.uid === uid ? 'shuffle' : null
  }
  if (game.phase === 'deal') {
    if (positionsToUnlock(game, uid).length > 0) return 'unlock'
    const readyToDeclare =
      game.mustIncludeDiamond3 &&
      locksDone(game) &&
      !game.diamond3Holder &&
      !(uid in game.diamond3Declared)
    return readyToDeclare ? 'declare' : null
  }
  if (game.phase === 'scoring' && !(uid in game.keys)) return 'reveal'
  return null
}

const startPlay = (table: TableState, game: Game, leader: number, now: number): TableState => ({
  ...table,
  game: {
    ...game,
    phase: 'play',
    leader,
    toAct: leader,
    topPlay: null,
    passesInRow: 0,
    passedThisRound: [],
    firstPlay: true,
    deadline: now + TIMING.turnMs,
  },
  updatedAt: now,
})

const shuffleDeck = (
  table: TableState,
  actor: Actor,
  key: bigint,
  order: readonly number[],
): TableState => {
  const game = table.game
  if (pendingStep(table, actor.uid) !== 'shuffle' || !game) throw new StaleActionError()
  if (!isPermutation(order, DECK_SIZE) || game.deck.length !== DECK_SIZE) {
    throw new Error('The shuffle was not valid.')
  }
  const deck = order.map((from) => ({
    c: applyKey(game.deck[from].c, key),
    locks: [...game.deck[from].locks, actor.uid],
  }))
  const shuffleTurn = game.shuffleTurn + 1
  const phase = shuffleTurn === MAX_SEATS ? 'deal' : 'shuffle'
  return {
    ...table,
    game: {
      ...game,
      shuffleTurn,
      phase,
      deck,
      deadline: actor.now + TIMING.cryptoTurnMs,
    },
    updatedAt: actor.now,
  }
}

const afterDeal = (table: TableState, game: Game, now: number): TableState => {
  if (game.mustIncludeDiamond3 && !game.diamond3Holder) {
    return {
      ...table,
      game: { ...game, deadline: now + TIMING.cryptoTurnMs },
      updatedAt: now,
    }
  }
  const leaderUid = game.diamond3Holder ?? table.lastWinner
  const leader = leaderUid ? playerIndex(game, leaderUid) : -1
  return startPlay(table, game, leader >= 0 ? leader : 0, now)
}

const unlockCards = (table: TableState, actor: Actor, key: bigint): TableState => {
  const game = table.game
  if (!game || game.phase !== 'deal') throw new StaleActionError()
  const positions = new Set(positionsToUnlock(game, actor.uid))
  if (positions.size === 0) throw new StaleActionError()
  const inverse = unlockKey(key)
  const deck = game.deck.map((card, position) =>
    positions.has(position)
      ? { c: applyKey(card.c, inverse), locks: card.locks.filter((lock) => lock !== actor.uid) }
      : card,
  )
  const next: Game = { ...game, deck }
  if (!locksDone(next)) {
    return {
      ...table,
      game: { ...next, deadline: actor.now + TIMING.cryptoTurnMs },
      updatedAt: actor.now,
    }
  }
  return afterDeal(table, next, actor.now)
}

const declareDiamond3 = (table: TableState, actor: Actor, holds: boolean): TableState => {
  const game = table.game
  if (!game || game.phase !== 'deal' || !game.mustIncludeDiamond3) throw new StaleActionError()
  if (!locksDone(game) || game.diamond3Holder || actor.uid in game.diamond3Declared) {
    throw new StaleActionError()
  }
  const declared = { ...game.diamond3Declared, [actor.uid]: holds }
  if (Object.keys(declared).length < MAX_SEATS) {
    return { ...table, game: { ...game, diamond3Declared: declared }, updatedAt: actor.now }
  }
  const holder = game.players.find((player) => declared[player.uid])?.uid
  if (!holder) throw new Error('The deal has no ♦3.')
  return startPlay(
    table,
    { ...game, diamond3Declared: declared, diamond3Holder: holder },
    playerIndex(game, holder),
    actor.now,
  )
}

const playedPositions = (game: Game, uid: string) =>
  new Set(
    game.plays
      .filter((play) => play.uid === uid && play.positions)
      .flatMap((play) => play.positions ?? []),
  )

const readHand = (table: TableState | null, uid: string, key: bigint): OwnCard[] | null => {
  const game = table?.game
  if (!table || !game || game.phase === 'shuffle') return null
  const index = playerIndex(game, uid)
  if (index < 0 || game.deck.length !== DECK_SIZE) return null
  const played = playedPositions(game, uid)
  try {
    const inverse = unlockKey(key)
    return ownPositions(index)
      .filter((position) => !played.has(position))
      .map((position) => {
        const card = game.deck[position]
        if (!card || card.locks.length !== 1 || card.locks[0] !== uid) {
          throw new Error('hidden')
        }
        return { card: decodeCard(applyKey(card.c, inverse)), position }
      })
  } catch {
    return null
  }
}

const initialDeck = () => PLAIN_DECK.map((cipher) => ({ c: cipher, locks: [] as string[] }))

const diamond3Required = (table: TableState) =>
  table.lastWinner === null || table.options.firstLead === 'diamond3Always'

export {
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
}
export type { CryptoStep, OwnCard }

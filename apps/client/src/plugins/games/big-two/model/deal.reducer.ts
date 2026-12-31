import { DIAMOND3 } from './cards.catalog.ts'
import { DECK_SIZE, HAND_SIZE, MAX_SEATS, TIMING } from './constants.ts'
import {
  PLAIN_DECK,
  applyKey,
  decodeCard,
  isPermutation,
  keyFromText,
  unlockKey,
} from './deck-lock.helper.ts'
import { playerIndex } from './rules.helper.ts'
import { StaleActionError, withLog, type Actor } from './table.reducer.ts'
import type { Game, TableState } from './table.dto.ts'

type CryptoStep = 'shuffle' | 'unlock' | 'check' | 'reveal'

interface OwnCard {
  card: number
  position: number
}

const ownPositions = (index: number) =>
  Array.from({ length: HAND_SIZE }, (_, offset) => index * HAND_SIZE + offset)

const dealtCount = (game: Game) => game.players.length * HAND_SIZE

const positionsToUnlock = (game: Game, uid: string): number[] => {
  const index = playerIndex(game, uid)
  if (index < 0) return []
  const own = new Set(ownPositions(index))
  const dealt = dealtCount(game)
  return game.deck.flatMap((card, position) =>
    position < dealt && !own.has(position) && card.locks.includes(uid) ? [position] : [],
  )
}

const locksDone = (game: Game) =>
  game.deck.length === DECK_SIZE &&
  game.deck.every((card, position) => {
    if (position >= dealtCount(game)) return true
    const owner = game.players[Math.floor(position / HAND_SIZE)]
    return card.locks.length === 1 && card.locks[0] === owner.uid
  })

const awaitsHandCheck = (game: Game, uid: string): boolean => {
  if (!locksDone(game)) return false
  if (game.mustIncludeDiamond3) return !game.diamond3Holder && !(uid in game.diamond3Declared)
  return !game.handCheck?.done.includes(uid)
}

const pendingStep = (table: TableState | null, uid: string): CryptoStep | null => {
  const game = table?.game
  if (!table || !game || game.phase === 'done' || table.pause) return null
  if (playerIndex(game, uid) < 0) return null
  if (game.phase === 'shuffle') {
    return game.players[game.shuffleTurn]?.uid === uid ? 'shuffle' : null
  }
  if (game.phase === 'deal') {
    if (positionsToUnlock(game, uid).length > 0) return 'unlock'
    return awaitsHandCheck(game, uid) ? 'check' : null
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
    throw new Error('洗牌唔啱。')
  }
  const deck = order.map((from) => ({
    c: applyKey(game.deck[from].c, key),
    locks: [...game.deck[from].locks, actor.uid],
  }))
  const shuffleTurn = game.shuffleTurn + 1
  const phase = shuffleTurn === game.players.length ? 'deal' : 'shuffle'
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

const startByWinner = (table: TableState, game: Game, now: number): TableState => {
  const leader = table.lastWinner ? playerIndex(game, table.lastWinner) : -1
  return startPlay(table, game, leader >= 0 ? leader : 0, now)
}

const everyPlayerIn = (game: Game, uids: readonly string[] | undefined) =>
  game.players.every((player) => uids?.includes(player.uid))

const afterDeal = (table: TableState, game: Game, now: number): TableState => {
  if (!game.mustIncludeDiamond3 && !everyPlayerIn(game, game.handCheck?.ready)) {
    return startByWinner(table, game, now)
  }
  return {
    ...table,
    game: { ...game, deadline: now + TIMING.cryptoTurnMs },
    updatedAt: now,
  }
}

const passHandCheck = (table: TableState, actor: Actor): TableState => {
  const game = table.game
  if (!game || game.mustIncludeDiamond3 || pendingStep(table, actor.uid) !== 'check') {
    throw new StaleActionError()
  }
  const done = [...(game.handCheck?.done ?? []), actor.uid]
  const next: Game = { ...game, handCheck: { ready: game.handCheck?.ready ?? [], done } }
  if (everyPlayerIn(next, done)) return startByWinner(table, next, actor.now)
  return { ...table, game: next, updatedAt: actor.now }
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
  const ready = [...(game.handCheck?.ready ?? []), actor.uid]
  const next: Game = { ...game, deck, handCheck: { ready, done: [] } }
  if (!locksDone(next)) {
    return {
      ...table,
      game: { ...next, deadline: actor.now + TIMING.cryptoTurnMs },
      updatedAt: actor.now,
    }
  }
  return afterDeal(table, next, actor.now)
}

const leadWithoutDiamond3 = (table: TableState, game: Game, now: number): TableState => {
  if (game.players.length === MAX_SEATS) throw new Error('派牌冇階磚3（♦3）。')
  const winner = table.lastWinner ? playerIndex(game, table.lastWinner) : -1
  const leader = winner >= 0 ? winner : 0
  const name = table.seats[game.players[leader].seat]?.name ?? '有位玩家'
  return withLog(
    startPlay(table, { ...game, mustIncludeDiamond3: false }, leader, now),
    `冇人攞到階磚3（♦3），由 ${name} 行頭，第一手出乜都得。`,
  )
}

const declareDiamond3 = (table: TableState, actor: Actor, holds: boolean): TableState => {
  const game = table.game
  if (!game || game.phase !== 'deal' || !game.mustIncludeDiamond3) throw new StaleActionError()
  if (!locksDone(game) || game.diamond3Holder || actor.uid in game.diamond3Declared) {
    throw new StaleActionError()
  }
  const declared = { ...game.diamond3Declared, [actor.uid]: holds }
  if (Object.keys(declared).length < game.players.length) {
    return { ...table, game: { ...game, diamond3Declared: declared }, updatedAt: actor.now }
  }
  const holder = game.players.find((player) => declared[player.uid])?.uid
  if (!holder) return leadWithoutDiamond3(table, { ...game, diamond3Declared: declared }, actor.now)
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

const falseDeclaration = (game: Game): string | null => {
  for (const [uid, holds] of Object.entries(game.diamond3Declared)) {
    const index = playerIndex(game, uid)
    const keyText = game.keys[uid]
    const key = keyText ? keyFromText(keyText) : null
    if (index < 0 || !key) return uid
    const inverse = unlockKey(key)
    try {
      const hasDiamond3 = ownPositions(index).some(
        (position) => decodeCard(applyKey(game.deck[position].c, inverse)) === DIAMOND3,
      )
      if (hasDiamond3 !== holds) return uid
    } catch {
      return uid
    }
  }
  return null
}

const initialDeck = () => PLAIN_DECK.map((cipher) => ({ c: cipher, locks: [] as string[] }))

const diamond3Required = (table: TableState) =>
  table.lastWinner === null || table.options.firstLead === 'diamond3Always'

export {
  declareDiamond3,
  diamond3Required,
  falseDeclaration,
  initialDeck,
  locksDone,
  ownPositions,
  passHandCheck,
  pendingStep,
  positionsToUnlock,
  readHand,
  shuffleDeck,
  unlockCards,
}
export type { CryptoStep, OwnCard }

import { DIAMOND3, RANK_LABELS } from '@/plugins/games/big-two/model/cards.catalog.ts'
import {
  DECK_SIZE,
  DEFAULT_OPTIONS,
  HAND_SIZE,
  TIMING,
} from '@/plugins/games/big-two/model/constants.ts'
import {
  createKey,
  createPermutation,
  PLAIN_DECK,
  type RandomBytes,
} from '@/plugins/games/big-two/model/deck-lock.helper.ts'
import {
  applyAutoMove,
  declareDiamond3,
  passTurn,
  pendingStep,
  playCards,
  readHand,
  revealKey,
  shuffleDeck,
  startGame,
  unlockCards,
  type OwnCard,
} from '@/plugins/games/big-two/model/game.reducer.ts'
import { openTable, sitDown, type Actor } from '@/plugins/games/big-two/model/table.reducer.ts'
import type { BigTwoOptions, TableState } from '@/plugins/games/big-two/model/table.dto.ts'

const RANKS = {
  '3': 0,
  '4': 1,
  '5': 2,
  '6': 3,
  '7': 4,
  '8': 5,
  '9': 6,
  '10': 7,
  J: 8,
  Q: 9,
  K: 10,
  A: 11,
  '2': 12,
} as const

const SUITS = { d: 0, c: 1, h: 2, s: 3 } as const
type RankLabel = keyof typeof RANKS
type SuitLabel = keyof typeof SUITS

const C = (rank: RankLabel, suit: SuitLabel) => RANKS[rank] * 4 + SUITS[suit]

const seededRandom = (seed: number): RandomBytes => {
  let state = seed >>> 0 || 1
  return (length) => {
    const bytes = new Uint8Array(length)
    for (let index = 0; index < length; index += 1) {
      state ^= state << 13
      state ^= state >>> 17
      state ^= state << 5
      bytes[index] = state & 0xff
    }
    return bytes
  }
}

const actor = (uid: string, now = 1_000): Actor => ({ uid, name: uid.toUpperCase(), now })

const seatedTable = (
  stacks: Record<string, number>,
  now = 1_000,
  pointValue = 10,
  options: BigTwoOptions = { ...DEFAULT_OPTIONS },
): TableState => {
  const uids = Object.keys(stacks)
  let table = openTable(null, { name: 'Test', pointValue }, actor(uids[0] ?? 'a', now))
  table = { ...table, options }
  uids.forEach((uid, seat) => {
    table = sitDown(table, { seat, buyIn: 520 }, actor(uid, now))
  })
  return {
    ...table,
    seats: table.seats.map((seat) => (seat ? { ...seat, stack: stacks[seat.uid] } : seat)),
  }
}

interface ManualPlayer {
  uid: string
  hand: number[]
  count?: number
  autoMoves?: number
}

interface ManualOptions {
  leader?: number
  mustIncludeDiamond3?: boolean
  lastWinner?: string | null
  pointValue?: number
  options?: BigTwoOptions
  now?: number
  gameNo?: number
}

const manualTable = (players: ManualPlayer[], overrides: ManualOptions = {}): TableState => {
  const now = overrides.now ?? 1_000
  const pointValue = overrides.pointValue ?? 10
  const base = seatedTable(
    Object.fromEntries(players.map((player) => [player.uid, 5_200])),
    now,
    pointValue,
    overrides.options ?? { ...DEFAULT_OPTIONS },
  )
  const leader = overrides.leader ?? 0
  const game: NonNullable<TableState['game']> = {
    no: overrides.gameNo ?? 1,
    phase: 'play',
    players: players.map((player, seat) => ({
      uid: player.uid,
      seat,
      cardCount: player.count ?? player.hand.length,
      autoMoves: player.autoMoves ?? 0,
    })),
    deck: PLAIN_DECK.map((cipher) => ({ c: cipher, locks: [] })),
    shuffleTurn: 4,
    keys: {},
    diamond3Declared: {},
    diamond3Holder: null,
    toAct: leader,
    leader,
    topPlay: null,
    passesInRow: 0,
    passedThisRound: [],
    firstPlay: true,
    mustIncludeDiamond3: overrides.mustIncludeDiamond3 ?? false,
    missedHighest: null,
    deadline: now + TIMING.turnMs,
    plays: [],
    results: [],
    winner: null,
    summary: '',
    endedAt: null,
    stacksBefore: players.map(() => 5_200),
  }
  return {
    ...base,
    lastWinner: overrides.lastWinner ?? null,
    gameNo: game.no,
    game,
  }
}

const playerIndexOf = (table: TableState, uid: string) =>
  table.game?.players.findIndex((player) => player.uid === uid) ?? -1

const play = (
  table: TableState,
  hands: Record<string, number[]>,
  uid: string,
  cards: number[],
  now = 3_000,
) => {
  const index = playerIndexOf(table, uid)
  const hand = hands[uid]
  const positions = cards.map((card) => index * HAND_SIZE + hand.indexOf(card))
  const next = playCards(table, actor(uid, now), cards, positions, hand)
  hands[uid] = hand.filter((card) => !cards.includes(card))
  return next
}

const pass = (table: TableState, uid: string, now = 3_000, auto = false) =>
  passTurn(table, actor(uid, now), auto)

const autoMove = (table: TableState, hands: Record<string, number[]>, uid: string, now = 3_000) => {
  const index = playerIndexOf(table, uid)
  const hand = hands[uid]
  const own: OwnCard[] = hand.map((card, offset) => ({
    card,
    position: index * HAND_SIZE + offset,
  }))
  const next = applyAutoMove(table, actor(uid, now), own)
  const last = next.game?.plays[next.game.plays.length - 1]
  if (last?.uid === uid && last.cards) {
    hands[uid] = hand.filter((card) => !last.cards?.includes(card))
  }
  return next
}

class KeyRing {
  private readonly keys = new Map<string, bigint>()
  constructor(private readonly random: RandomBytes) {}
  key(uid: string, gameNo: number) {
    const id = `${uid}:${gameNo}`
    const existing = this.keys.get(id)
    if (existing) return existing
    const created = createKey(this.random)
    this.keys.set(id, created)
    return created
  }
}

const runCrypto = (start: TableState, ring: KeyRing, random: RandomBytes, now = 2_000) => {
  let table = start
  for (let guard = 0; guard < 300; guard += 1) {
    const game = table.game
    if (!game) return table
    const players = game.players
    const nextPlayer = players.find((player) => pendingStep(table, player.uid) !== null)
    if (!nextPlayer) return table
    const step = pendingStep(table, nextPlayer.uid)
    const key = ring.key(nextPlayer.uid, game.no)
    const who = actor(nextPlayer.uid, now)
    if (step === 'shuffle') {
      table = shuffleDeck(table, who, key, createPermutation(DECK_SIZE, random))
    } else if (step === 'unlock') {
      table = unlockCards(table, who, key)
    } else if (step === 'declare') {
      const hand = readHand(table, nextPlayer.uid, key)
      if (!hand) throw new Error('Could not read hand in fixture.')
      table = declareDiamond3(
        table,
        who,
        hand.some((entry) => entry.card === DIAMOND3),
      )
    } else if (step === 'reveal') {
      table = revealKey(table, who, key)
    }
  }
  throw new Error('Crypto steps did not settle.')
}

const dealGame = (table: TableState, ring: KeyRing, random: RandomBytes, now = 2_000) =>
  runCrypto(startGame(table, actor(table.hostUid ?? '', now)), ring, random, now)

const ownCards = (table: TableState, uid: string, key: bigint) => {
  const hand = readHand(table, uid, key)
  if (!hand) throw new Error('No hand')
  return hand
}

const totalReserves = (table: TableState) =>
  table.seats.reduce((sum, seat) => sum + (seat?.stack ?? 0), 0) +
  table.unclaimed.reduce((sum, entry) => sum + entry.amount, 0)

const handOf = (cards: number[]) => cards

export {
  C,
  KeyRing,
  RANK_LABELS,
  actor,
  autoMove,
  dealGame,
  handOf,
  manualTable,
  ownCards,
  pass,
  play,
  runCrypto,
  seatedTable,
  seededRandom,
  totalReserves,
}
export type { ManualOptions, ManualPlayer, RankLabel, SuitLabel }

import * as z from 'zod/mini'
import {
  DECK_SIZE,
  DEFAULT_OPTIONS,
  HAND_SIZE,
  MAX_SEATS,
  MIN_SEATS,
  POINT_LIMITS,
  TEXT_LIMITS,
} from './constants.ts'

const points = z.int().check(z.gte(0))
const timestamp = z.int().check(z.gte(0))
const uid = z.string().check(z.minLength(1), z.maxLength(128))
const cardId = z.int().check(z.gte(0), z.lt(DECK_SIZE))
const seatIndex = z.int().check(z.gte(0), z.lt(MAX_SEATS))
const cipher = z.string().check(z.regex(/^[0-9a-f]{1,256}$/))
const name = (limit: number) => z.string().check(z.minLength(1), z.maxLength(limit))

const options = z.object({
  straightOrder: z.enum(['aceHigh', 'hk', 'noLowAce']),
  flushCompare: z.enum(['rankFirst', 'suitFirst']),
  firstLead: z.enum(['winnerLeads', 'diamond3Always']),
  passLocksRound: z.boolean(),
  lastCardMode: z.enum(['penalty', 'block', 'off']),
  noFinishOnSpade2: z.boolean(),
  dragonWins: z.boolean(),
  chaoTable: z.enum(['standard', 'wide']),
  twosLeftDouble: z.boolean(),
  bigHandLeftDouble: z.boolean(),
  finishBonus: z.boolean(),
  maxMultiplier: z.int().check(z.gte(2), z.lte(64)),
  settlement: z.enum(['winnerTakes', 'pairwise']),
  direction: z.enum(['ccw', 'cw']),
})

const combo = z.object({
  size: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(5)]),
  type: z.enum([
    'single',
    'pair',
    'triple',
    'straight',
    'flush',
    'fullHouse',
    'fourOfAKind',
    'straightFlush',
  ]),
  key: z.array(z.int()).check(z.maxLength(8)),
})

const seat = z.object({
  uid,
  name: name(TEXT_LIMITS.playerName),
  stack: points,
})

const unclaimedEntry = z.object({
  uid,
  name: name(TEXT_LIMITS.playerName),
  amount: points,
})

const gamePlayer = z.object({
  uid,
  seat: seatIndex,
  cardCount: z.int().check(z.gte(0), z.lte(HAND_SIZE)),
  autoMoves: points,
})

const topPlay = z.object({
  uid,
  cards: z.array(cardId).check(z.minLength(1), z.maxLength(5)),
  positions: z
    .array(z.int().check(z.gte(0), z.lt(DECK_SIZE)))
    .check(z.minLength(1), z.maxLength(5)),
  combo,
})

const playRecord = z.object({
  uid,
  cards: z.nullable(z.array(cardId).check(z.minLength(1), z.maxLength(5))),
  positions: z.nullable(
    z.array(z.int().check(z.gte(0), z.lt(DECK_SIZE))).check(z.minLength(1), z.maxLength(5)),
  ),
})

const gameResult = z.object({
  uid,
  cardsLeft: z.int().check(z.gte(0), z.lte(HAND_SIZE)),
  multiplier: points,
  points,
  net: z.int(),
  coins: z.int(),
})

const deckCard = z.object({
  c: cipher,
  locks: z.array(uid).check(z.maxLength(MAX_SEATS)),
})

const pause = z.object({
  since: timestamp,
  resumeBy: timestamp,
  dropped: z.array(uid).check(z.minLength(1), z.maxLength(MAX_SEATS)),
  cause: z.enum(['presence', 'idle']),
  turnLeftMs: points,
})

const handCheck = z.object({
  ready: z.array(uid).check(z.maxLength(MAX_SEATS)),
  done: z.array(uid).check(z.maxLength(MAX_SEATS)),
})

const shownHand = z.object({
  uid,
  cards: z.array(cardId).check(z.length(HAND_SIZE)),
})

const game = z.object({
  no: points,
  phase: z.enum(['shuffle', 'deal', 'play', 'scoring', 'done']),
  players: z.array(gamePlayer).check(z.minLength(MIN_SEATS), z.maxLength(MAX_SEATS)),
  deck: z.array(deckCard).check(z.maxLength(DECK_SIZE)),
  shuffleTurn: z.int().check(z.gte(0), z.lte(MAX_SEATS)),
  keys: z.record(z.string(), cipher),
  diamond3Declared: z.record(z.string(), z.boolean()),
  diamond3Holder: z.nullable(uid),
  handCheck: z.optional(handCheck),
  redealOf: z.optional(shownHand),
  redeals: z.optional(points),
  toAct: z.nullable(z.int().check(z.gte(0), z.lt(MAX_SEATS))),
  leader: z.int().check(z.gte(-1), z.lt(MAX_SEATS)),
  topPlay: z.nullable(topPlay),
  passesInRow: z.int().check(z.gte(0), z.lte(MAX_SEATS)),
  passedThisRound: z.array(uid).check(z.maxLength(MAX_SEATS)),
  firstPlay: z.boolean(),
  mustIncludeDiamond3: z.boolean(),
  missedHighest: z.nullable(uid),
  deadline: timestamp,
  plays: z.array(playRecord).check(z.maxLength(TEXT_LIMITS.plays)),
  results: z.array(gameResult).check(z.maxLength(MAX_SEATS)),
  winner: z.nullable(uid),
  summary: z.string().check(z.maxLength(240)),
  endedAt: z.nullable(timestamp),
  stacksBefore: z.array(points).check(z.length(MAX_SEATS)),
})

const pastGame = z.object({
  no: points,
  winnerUid: z.nullable(uid),
  results: z.array(gameResult).check(z.maxLength(MAX_SEATS)),
  endedAt: timestamp,
  summary: z.string().check(z.maxLength(240)),
})

const table = z.object({
  version: z.literal(1),
  name: name(TEXT_LIMITS.tableName),
  hostUid: z.nullable(uid),
  pointValue: z.int().check(z.gte(POINT_LIMITS.min), z.lte(POINT_LIMITS.max)),
  options,
  seats: z.array(z.nullable(seat)).check(z.length(MAX_SEATS)),
  unclaimed: z.array(unclaimedEntry).check(z.maxLength(MAX_SEATS * 2)),
  gameNo: points,
  lastWinner: z.nullable(uid),
  game: z.nullable(game),
  pause: z.nullable(pause),
  history: z.array(pastGame).check(z.maxLength(TEXT_LIMITS.history)),
  log: z.array(z.string().check(z.maxLength(240))).check(z.maxLength(TEXT_LIMITS.log)),
  updatedAt: timestamp,
})

type BigTwoOptions = z.infer<typeof options>
type Combo = z.infer<typeof combo>
type ComboType = Combo['type']
type GameResult = z.infer<typeof gameResult>
type Seat = z.infer<typeof seat>
type UnclaimedEntry = z.infer<typeof unclaimedEntry>
type GamePlayer = z.infer<typeof gamePlayer>
type TopPlay = z.infer<typeof topPlay>
type PlayRecord = z.infer<typeof playRecord>
type DeckCard = z.infer<typeof deckCard>
type Pause = z.infer<typeof pause>
type ShownHand = z.infer<typeof shownHand>
type Game = z.infer<typeof game>
type PastGame = z.infer<typeof pastGame>
type TableState = z.infer<typeof table>
type GamePhase = Game['phase']

const versionOnly = z.object({ version: z.int() })
const recordOnly = z.record(z.string(), z.unknown())

const withDefaults = (value: unknown): unknown => {
  const parsed = z.safeParse(recordOnly, value)
  if (!parsed.success) return value
  const source = parsed.data
  return {
    ...source,
    options: source.options ?? { ...DEFAULT_OPTIONS },
    unclaimed: source.unclaimed ?? [],
    gameNo: source.gameNo ?? 0,
    lastWinner: source.lastWinner ?? null,
    pause: source.pause ?? null,
    history: source.history ?? [],
    log: source.log ?? [],
    game: source.game ?? null,
  }
}

const readTable = (value: unknown): TableState | null => {
  if (value === null || value === undefined) return null
  const version = z.safeParse(versionOnly, value)
  if (version.success && version.data.version > 1) {
    throw new Error('呢張枱用緊新版本，請重新載入 Gather。')
  }
  const result = z.safeParse(table, withDefaults(value))
  if (result.success) return result.data
  throw new Error('讀唔到呢張枱。')
}

export { readTable }
export type {
  BigTwoOptions,
  Combo,
  ComboType,
  DeckCard,
  Game,
  GamePhase,
  GamePlayer,
  GameResult,
  PastGame,
  Pause,
  PlayRecord,
  Seat,
  ShownHand,
  TableState,
  TopPlay,
  UnclaimedEntry,
}

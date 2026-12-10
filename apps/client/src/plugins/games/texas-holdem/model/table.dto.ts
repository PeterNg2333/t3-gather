import * as z from 'zod/mini'
import { BOARD_SIZE, DECK_SIZE, HOLE_SIZE, MAX_SEATS, TEXT_LIMITS } from './constants.ts'

const chips = z.int().check(z.gte(0))
const timestamp = z.int().check(z.gte(0))
const uid = z.string().check(z.minLength(1), z.maxLength(128))
const cardId = z.int().check(z.gte(0), z.lt(DECK_SIZE))
const seatIndex = z.int().check(z.gte(0), z.lt(MAX_SEATS))
const cipher = z.string().check(z.regex(/^[0-9a-f]{1,256}$/))
const name = (limit: number) => z.string().check(z.minLength(1), z.maxLength(limit))

const seat = z.object({
  uid,
  name: name(TEXT_LIMITS.playerName),
  stack: chips,
  sittingOut: z.boolean(),
})

const handPlayer = z.object({
  uid,
  seat: seatIndex,
  bet: chips,
  committed: chips,
  folded: z.boolean(),
  allIn: z.boolean(),
  acted: z.boolean(),
  hole: z.nullable(z.array(cardId).check(z.length(HOLE_SIZE))),
})

const deckCard = z.object({
  c: cipher,
  locks: z.array(uid).check(z.maxLength(MAX_SEATS)),
})

const handResult = z.object({
  uid,
  won: chips,
  label: z.string().check(z.maxLength(80)),
})

const hand = z.object({
  no: chips,
  phase: z.enum(['shuffle', 'deal', 'betting', 'reveal', 'showdown', 'done']),
  street: z.enum(['preflop', 'flop', 'turn', 'river']),
  players: z.array(handPlayer).check(z.minLength(2), z.maxLength(MAX_SEATS)),
  deck: z.array(deckCard).check(z.maxLength(DECK_SIZE)),
  shuffleTurn: chips,
  board: z.array(cardId).check(z.maxLength(BOARD_SIZE)),
  toAct: z.nullable(chips),
  currentBet: chips,
  minRaise: chips,
  deadline: timestamp,
  endedAt: z.nullable(timestamp),
  results: z.array(handResult).check(z.maxLength(MAX_SEATS)),
  summary: z.string().check(z.maxLength(240)),
})

const table = z.object({
  version: z.literal(1),
  name: name(TEXT_LIMITS.tableName),
  hostUid: z.nullable(uid),
  blinds: z.object({ small: z.int().check(z.gte(1)), big: z.int().check(z.gte(2)) }),
  seats: z.array(z.nullable(seat)).check(z.length(MAX_SEATS)),
  dealerSeat: z.int().check(z.gte(-1), z.lt(MAX_SEATS)),
  handNo: chips,
  running: z.boolean(),
  hand: z.nullable(hand),
  updatedAt: timestamp,
  log: z.array(z.string().check(z.maxLength(240))).check(z.maxLength(TEXT_LIMITS.log)),
})

type TableState = z.infer<typeof table>
type Seat = z.infer<typeof seat>
type Hand = z.infer<typeof hand>
type HandPlayer = z.infer<typeof handPlayer>
type DeckCard = z.infer<typeof deckCard>
type HandResult = z.infer<typeof handResult>
type Street = Hand['street']
type Blinds = TableState['blinds']

const versionOnly = z.object({ version: z.int() })

const readTable = (value: unknown): TableState | null => {
  if (value === null || value === undefined) return null
  const result = z.safeParse(table, value)
  if (result.success) return result.data
  const version = z.safeParse(versionOnly, value)
  if (version.success && version.data.version > 1) {
    throw new Error('This table uses a newer version. Please reload Gather.')
  }
  throw new Error('This table could not be read.')
}

export { readTable }
export type { Blinds, DeckCard, Hand, HandPlayer, HandResult, Seat, Street, TableState }

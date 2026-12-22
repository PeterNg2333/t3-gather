import * as z from 'zod/mini'
import type {
  AssistLevel,
  CompactBall,
  EightBallRule,
  FoulZone,
  GameVariant,
  MatchRules,
  RaceTarget,
  Shot,
  TableDifficulty,
} from './billiards.types.ts'
import {
  ASSIST_LEVELS,
  CUE,
  DEFAULT_RULES,
  DIFFICULTIES,
  EIGHT_BALL_RULES,
  FOUL_ZONES,
  GAME_VARIANTS,
  RACE_TARGETS,
  ROOM_DOC,
  TABLE,
} from './constants.ts'
import { fromCompactBalls, toCompactBalls } from './rack.helper.ts'
import type { GameState, Group, Phase, Seat } from './rules.reducer.ts'

interface RoomSeat {
  uid: string
  name: string
}

interface RecordedShot {
  seq: number
  shooterUid: string
  shot: Shot
  startBalls: CompactBall[]
  calledPocket: number | null
}

interface StoredGameState {
  rules: MatchRules
  balls: CompactBall[]
  turn: Seat
  breaker: Seat
  players: [{ name: string; group: Group | null }, { name: string; group: Group | null }]
  phase: Phase
  isBreak: boolean
  shots: number
  streak: number
  rackNumber: number
  rackWins: [number, number]
  foulZoneActive: FoulZone
  calledPocket: number | null
  winner: Seat | null
  message: string
}

interface BilliardsRoomState {
  status: 'lobby' | 'playing' | 'finished'
  hostUid: string
  seats: [RoomSeat | null, RoomSeat | null]
  rules: MatchRules
  game: StoredGameState | null
  lastShot: RecordedShot | null
  updatedAt: number
}

const isOneOf = <T>(list: readonly T[], value: unknown): value is T =>
  (list as readonly unknown[]).includes(value)

const FiniteNumber = z.number()
const SeatIndexSchema = z.union([z.literal(0), z.literal(1)])
const GroupSchema = z.nullable(z.union([z.literal('solids'), z.literal('stripes')]))
const PhaseSchema = z.union([
  z.literal('aiming'),
  z.literal('placing'),
  z.literal('rack-over'),
  z.literal('over'),
])

const MatchRulesSchema = z.strictObject({
  variant: z.custom<GameVariant>((value) => isOneOf(GAME_VARIANTS, value)),
  difficulty: z.custom<TableDifficulty>((value) => isOneOf(DIFFICULTIES, value)),
  maxAssist: z.custom<AssistLevel>((value) => isOneOf(ASSIST_LEVELS, value)),
  foulZone: z.custom<FoulZone>((value) => isOneOf(FOUL_ZONES, value)),
  eightBallRule: z.custom<EightBallRule>((value) => isOneOf(EIGHT_BALL_RULES, value)),
  raceTo: z.custom<RaceTarget>((value) => isOneOf(RACE_TARGETS, value)),
})

const CompactBallSchema = z.strictObject({
  id: z.number().check(z.int(), z.gte(0), z.lte(15)),
  x: FiniteNumber.check(z.gte(-1), z.lte(TABLE.width + 1)),
  y: FiniteNumber.check(z.gte(-1), z.lte(TABLE.height + 1)),
  pocketed: z.boolean(),
})

const ShotSchema = z.strictObject({
  dirX: FiniteNumber.check(z.gte(-2), z.lte(2)),
  dirY: FiniteNumber.check(z.gte(-2), z.lte(2)),
  speed: FiniteNumber.check(z.gte(0), z.lte(CUE.maxSpeed)),
  side: FiniteNumber.check(z.gte(-1), z.lte(1)),
  vertical: FiniteNumber.check(z.gte(-1), z.lte(1)),
  elevation: z.optional(FiniteNumber.check(z.gte(0), z.lte(CUE.maxElevationDeg))),
})

const RoomSeatSchema = z.strictObject({
  uid: z.string().check(z.minLength(1), z.maxLength(128)),
  name: z.string().check(z.minLength(1), z.maxLength(ROOM_DOC.maxPlayerName)),
})

const PlayerSlotSchema = z.strictObject({
  name: z.string().check(z.minLength(1), z.maxLength(ROOM_DOC.maxPlayerName)),
  group: GroupSchema,
})

const PocketIdSchema = z.nullable(z.number().check(z.int(), z.gte(0), z.lte(ROOM_DOC.maxPocketId)))

const RecordedShotSchema = z.strictObject({
  seq: z.number().check(z.int(), z.gte(1)),
  shooterUid: z.string().check(z.minLength(1), z.maxLength(128)),
  shot: ShotSchema,
  startBalls: z.array(CompactBallSchema).check(z.maxLength(ROOM_DOC.maxBalls)),
  calledPocket: PocketIdSchema,
})

const StoredGameSchema = z.strictObject({
  rules: MatchRulesSchema,
  balls: z.array(CompactBallSchema).check(z.maxLength(ROOM_DOC.maxBalls)),
  turn: SeatIndexSchema,
  breaker: SeatIndexSchema,
  players: z.tuple([PlayerSlotSchema, PlayerSlotSchema]),
  phase: PhaseSchema,
  isBreak: z.boolean(),
  shots: z.number().check(z.int(), z.gte(0)),
  streak: z.number().check(z.int(), z.gte(0)),
  rackNumber: z.number().check(z.int(), z.gte(1)),
  rackWins: z.tuple([z.number().check(z.int(), z.gte(0)), z.number().check(z.int(), z.gte(0))]),
  foulZoneActive: z.custom<FoulZone>((value) => isOneOf(FOUL_ZONES, value)),
  calledPocket: PocketIdSchema,
  winner: z.nullable(SeatIndexSchema),
  message: z.string().check(z.maxLength(ROOM_DOC.maxMessage)),
})

const BilliardsRoomSchema = z.strictObject({
  status: z.union([z.literal('lobby'), z.literal('playing'), z.literal('finished')]),
  hostUid: z.string().check(z.maxLength(128)),
  seats: z.tuple([z.nullable(RoomSeatSchema), z.nullable(RoomSeatSchema)]),
  rules: MatchRulesSchema,
  game: z.nullable(StoredGameSchema),
  lastShot: z.nullable(RecordedShotSchema),
  updatedAt: FiniteNumber,
})

const readRoomState = (value: unknown): BilliardsRoomState | null => {
  if (value === null || value === undefined) return null
  return BilliardsRoomSchema.parse(value)
}

const packGame = (state: GameState): StoredGameState => ({
  rules: state.rules,
  balls: toCompactBalls(state.balls),
  turn: state.turn,
  breaker: state.breaker,
  players: [
    { name: state.players[0].name.slice(0, ROOM_DOC.maxPlayerName), group: state.players[0].group },
    { name: state.players[1].name.slice(0, ROOM_DOC.maxPlayerName), group: state.players[1].group },
  ],
  phase: state.phase,
  isBreak: state.isBreak,
  shots: state.shots,
  streak: state.streak,
  rackNumber: state.rackNumber,
  rackWins: [state.rackWins[0], state.rackWins[1]],
  foulZoneActive: state.foulZoneActive,
  calledPocket: state.calledPocket,
  winner: state.winner,
  message: state.message.slice(0, ROOM_DOC.maxMessage),
})

const unpackGame = (stored: StoredGameState): GameState => ({
  mode: 'duel',
  rules: { ...DEFAULT_RULES, ...stored.rules },
  balls: fromCompactBalls(stored.balls),
  turn: stored.turn,
  breaker: stored.breaker,
  players: [
    { name: stored.players[0].name, group: stored.players[0].group },
    { name: stored.players[1].name, group: stored.players[1].group },
  ],
  phase: stored.phase,
  isBreak: stored.isBreak,
  shots: stored.shots,
  streak: stored.streak,
  rackNumber: stored.rackNumber,
  rackWins: [stored.rackWins[0], stored.rackWins[1]],
  foulZoneActive: stored.foulZoneActive,
  calledPocket: stored.calledPocket,
  winner: stored.winner,
  message: stored.message,
})

export { BilliardsRoomSchema, packGame, readRoomState, unpackGame }
export type { BilliardsRoomState, RecordedShot, RoomSeat, StoredGameState }

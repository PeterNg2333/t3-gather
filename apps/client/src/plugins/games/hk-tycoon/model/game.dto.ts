import * as z from 'zod/mini'
import { ColorSchema } from '@/shared/assets/manifest.dto.ts'
import { AVATAR_PATTERNS } from '@/shared/constants.ts'
import type { AvatarSpec } from '@/shared/types.ts'
import {
  BOARD_THEME_IDS,
  GAME_MODE_IDS,
  HOME_STYLE_IDS,
  PIECE_IDS,
  WEATHER_IDS,
} from './constants.ts'

type BoardThemeId = (typeof BOARD_THEME_IDS)[number]
type PieceId = (typeof PIECE_IDS)[number]
type HomeStyleId = (typeof HOME_STYLE_IDS)[number]
type GameModeId = (typeof GAME_MODE_IDS)[number]
type MarketWeather = (typeof WEATHER_IDS)[number]
type GameStatus = 'lobby' | 'playing' | 'finished'
type TurnPhase = 'roll' | 'buy-prompt' | 'action'

interface DiceRoll {
  readonly d1: number
  readonly d2: number
  readonly isDoubles: boolean
}

interface PlayerState {
  readonly uid: string
  readonly name: string
  readonly isBot: boolean
  readonly color: string
  readonly avatar: AvatarSpec
  readonly piece: PieceId
  readonly homeStyle: HomeStyleId
  readonly cash: number
  readonly pos: number
  readonly jailTurns: number
  readonly jailFreeCards: number
  readonly bankrupt: boolean
  readonly doublesStreak: number
}

interface TileOwnership {
  readonly ownerUid: string
  readonly houses: number
  readonly mortgaged: boolean
}

interface PendingTrade {
  readonly id: string
  readonly fromUid: string
  readonly toUid: string
  readonly offerTileIds: readonly number[]
  readonly requestTileIds: readonly number[]
  readonly offerCash: number
  readonly requestCash: number
}

interface ActiveCard {
  readonly cardId: string
  readonly deck: 'chance' | 'chest'
  readonly actorUid: string
}

interface GameSettings {
  readonly mode: GameModeId
  readonly hkEventsEnabled: boolean
  readonly freeParkingPot: boolean
  readonly theme?: BoardThemeId
}

interface GameState {
  readonly status: GameStatus
  readonly hostUid: string
  readonly revision: number
  readonly seed: number
  readonly round: number
  readonly turnIndex: number
  readonly phase: TurnPhase
  readonly settings: GameSettings
  readonly players: readonly PlayerState[]
  readonly owned: Readonly<Record<string, TileOwnership>>
  readonly pot: number
  readonly weather: MarketWeather
  readonly weatherRoundsLeft: number
  readonly lastRoll: DiceRoll | null
  readonly activeCard: ActiveCard | null
  readonly pendingTrade: PendingTrade | null
  readonly winnerUid: string | null
  readonly updatedAt: number
}

const StoredAvatarSchema: z.ZodMiniType<AvatarSpec> = z.object({
  presetId: z.string().check(z.minLength(1), z.maxLength(64)),
  customImageUrl: z.optional(z.string().check(z.maxLength(524_288))),
  assetId: z.optional(z.string().check(z.maxLength(64))),
  actionAssetId: z.optional(z.string().check(z.maxLength(64))),
  mountAssetId: z.optional(z.string().check(z.maxLength(64))),
  tint: z.optional(ColorSchema),
  pattern: z.optional(z.enum(AVATAR_PATTERNS)),
})

const DiceRollSchema: z.ZodMiniType<DiceRoll> = z.object({
  d1: z.number().check(z.int(), z.gte(1), z.lte(6)),
  d2: z.number().check(z.int(), z.gte(1), z.lte(6)),
  isDoubles: z.boolean(),
})

const PlayerStateSchema: z.ZodMiniType<PlayerState> = z.object({
  uid: z.string().check(z.minLength(1), z.maxLength(128)),
  name: z.string().check(z.minLength(1), z.maxLength(64)),
  isBot: z.boolean(),
  color: z.string().check(z.regex(/^#[0-9a-fA-F]{6}$/)),
  avatar: StoredAvatarSchema,
  piece: z.enum(PIECE_IDS),
  homeStyle: z.enum(HOME_STYLE_IDS),
  cash: z.number().check(z.int(), z.gte(-100_000), z.lte(1_000_000)),
  pos: z.number().check(z.int(), z.gte(0), z.lte(39)),
  jailTurns: z.number().check(z.int(), z.gte(0), z.lte(10)),
  jailFreeCards: z.number().check(z.int(), z.gte(0), z.lte(10)),
  bankrupt: z.boolean(),
  doublesStreak: z.number().check(z.int(), z.gte(0), z.lte(5)),
})

const TileOwnershipSchema: z.ZodMiniType<TileOwnership> = z.object({
  ownerUid: z.string().check(z.minLength(1), z.maxLength(128)),
  houses: z.number().check(z.int(), z.gte(0), z.lte(5)),
  mortgaged: z.boolean(),
})

const PendingTradeSchema: z.ZodMiniType<PendingTrade> = z.object({
  id: z.string().check(z.minLength(1), z.maxLength(64)),
  fromUid: z.string().check(z.minLength(1), z.maxLength(128)),
  toUid: z.string().check(z.minLength(1), z.maxLength(128)),
  offerTileIds: z.array(z.number().check(z.int(), z.gte(0), z.lte(39))).check(z.maxLength(40)),
  requestTileIds: z.array(z.number().check(z.int(), z.gte(0), z.lte(39))).check(z.maxLength(40)),
  offerCash: z.number().check(z.int(), z.gte(0), z.lte(1_000_000)),
  requestCash: z.number().check(z.int(), z.gte(0), z.lte(1_000_000)),
})

const ActiveCardSchema: z.ZodMiniType<ActiveCard> = z.object({
  cardId: z.string().check(z.minLength(1), z.maxLength(64)),
  deck: z.enum(['chance', 'chest']),
  actorUid: z.string().check(z.minLength(1), z.maxLength(128)),
})

const GameSettingsSchema: z.ZodMiniType<GameSettings> = z.object({
  mode: z.enum(GAME_MODE_IDS),
  hkEventsEnabled: z.boolean(),
  freeParkingPot: z.boolean(),
  theme: z.optional(z.enum(BOARD_THEME_IDS)),
})

const GameStateSchema: z.ZodMiniType<GameState> = z.object({
  status: z.enum(['lobby', 'playing', 'finished']),
  hostUid: z.string().check(z.minLength(1), z.maxLength(128)),
  revision: z.number().check(z.int(), z.gte(0), z.lte(100_000)),
  seed: z.number().check(z.int(), z.gte(0), z.lte(2_147_483_647)),
  round: z.number().check(z.int(), z.gte(1), z.lte(200)),
  turnIndex: z.number().check(z.int(), z.gte(0), z.lte(7)),
  phase: z.enum(['roll', 'buy-prompt', 'action']),
  settings: GameSettingsSchema,
  players: z.array(PlayerStateSchema).check(z.maxLength(8)),
  owned: z.record(z.string(), TileOwnershipSchema),
  pot: z.number().check(z.int(), z.gte(0), z.lte(1_000_000)),
  weather: z.enum(WEATHER_IDS),
  weatherRoundsLeft: z.number().check(z.int(), z.gte(0), z.lte(20)),
  lastRoll: z.nullable(DiceRollSchema),
  activeCard: z.nullable(ActiveCardSchema),
  pendingTrade: z.nullable(PendingTradeSchema),
  winnerUid: z.nullable(z.string().check(z.minLength(1), z.maxLength(128))),
  updatedAt: z.number().check(z.gte(0)),
})

const boardThemeOf = (state: Pick<GameState, 'settings'> | null | undefined): BoardThemeId =>
  state?.settings.theme ?? 'hk'

const readGameState = (value: unknown): GameState | null => {
  if (value === null || value === undefined) return null
  const parsed = GameStateSchema.safeParse(value)
  if (!parsed.success) throw new Error('Invalid HK Tycoon room state.')
  return parsed.data
}

export { GameStateSchema, boardThemeOf, readGameState }
export type {
  ActiveCard,
  BoardThemeId,
  DiceRoll,
  GameModeId,
  GameSettings,
  GameState,
  GameStatus,
  HomeStyleId,
  MarketWeather,
  PendingTrade,
  PieceId,
  PlayerState,
  TileOwnership,
  TurnPhase,
}

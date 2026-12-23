import type { AvatarSpec } from '@/shared/types.ts'

const HK_TYCOON_PLUGIN_ID = 'hk-tycoon'
const HK_TYCOON_DEFAULT_ROOM_ID = 'lobby'
const HK_TYCOON_LOCALE_KEY = 'hk-tycoon.language'

const HK_TYCOON_CANVAS = {
  width: 1280,
  height: 720,
} as const

const BOARD_SIZE = 40
const MIN_PLAYERS = 2
const MAX_PLAYERS = 4
const GO_TILE_ID = 0
const JAIL_TILE_ID = 10
const FREE_PARKING_TILE_ID = 20
const GO_TO_JAIL_TILE_ID = 30

const STARTING_CASH_STANDARD = 1500
const STARTING_CASH_QUICK = 1200
const GO_SALARY = 200
const JAIL_BAIL = 50
const MAX_JAIL_TURNS = 3
const MAX_DOUBLES_STREAK = 3
const MAX_HOUSES = 4
const HOTEL_LEVEL = 5
const MAX_LOG_ENTRIES = 16
const MAX_ACTIVITY_ENTRIES = 12
const QUICK_MODE_MAX_ROUNDS = 16
const RATE_HIKE_MULTIPLIER = 1.25
const UNMORTGAGE_RATE = 1.1
const HOUSE_SELL_RATIO = 0.5
const BOT_STEP_DELAY_MS = 950

const PIECE_IDS = ['avatar', 'taxi', 'tram', 'minibus', 'milktea', 't3bot', 'tomato'] as const
const HOME_STYLE_IDS = ['classic', 'hk-deluxe'] as const
const GAME_MODE_IDS = ['standard', 'quick'] as const
const PROPERTY_GROUP_IDS = [
  'brown',
  'sky',
  'pink',
  'orange',
  'red',
  'yellow',
  'green',
  'blue',
] as const
const WEATHER_IDS = ['clear', 'typhoon8', 'rate-hike'] as const

const PLAYER_COLORS = ['#ef4444', '#06b6d4', '#f59e0b', '#10b981'] as const

const ROOM_DOC = {
  schemaVersion: 1,
  maxCash: 1_000_000,
  minCash: -100_000,
  maxRounds: 200,
  maxRevision: 100_000,
} as const

interface BotProfile {
  readonly uid: string
  readonly name: string
  readonly avatar: AvatarSpec
  readonly piece: (typeof PIECE_IDS)[number]
  readonly homeStyle: (typeof HOME_STYLE_IDS)[number]
}

const BOT_PROFILES: readonly BotProfile[] = [
  {
    uid: 'bot-t3',
    name: 'T3 Bot',
    avatar: { presetId: 'avatar-2', tint: '#38bdf8', pattern: 'none' },
    piece: 't3bot',
    homeStyle: 'hk-deluxe',
  },
  {
    uid: 'bot-milktea',
    name: 'Milk Tea',
    avatar: { presetId: 'avatar-3', tint: '#f59e0b', pattern: 'none' },
    piece: 'milktea',
    homeStyle: 'classic',
  },
  {
    uid: 'bot-tram',
    name: 'Ding-Ding',
    avatar: { presetId: 'avatar-4', tint: '#10b981', pattern: 'none' },
    piece: 'tram',
    homeStyle: 'hk-deluxe',
  },
]

export {
  BOARD_SIZE,
  BOT_PROFILES,
  BOT_STEP_DELAY_MS,
  FREE_PARKING_TILE_ID,
  GAME_MODE_IDS,
  GO_SALARY,
  GO_TILE_ID,
  GO_TO_JAIL_TILE_ID,
  HK_TYCOON_CANVAS,
  HK_TYCOON_DEFAULT_ROOM_ID,
  HK_TYCOON_LOCALE_KEY,
  HK_TYCOON_PLUGIN_ID,
  HOME_STYLE_IDS,
  HOTEL_LEVEL,
  HOUSE_SELL_RATIO,
  JAIL_BAIL,
  JAIL_TILE_ID,
  MAX_ACTIVITY_ENTRIES,
  MAX_DOUBLES_STREAK,
  MAX_HOUSES,
  MAX_JAIL_TURNS,
  MAX_LOG_ENTRIES,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PIECE_IDS,
  PLAYER_COLORS,
  PROPERTY_GROUP_IDS,
  QUICK_MODE_MAX_ROUNDS,
  RATE_HIKE_MULTIPLIER,
  ROOM_DOC,
  STARTING_CASH_QUICK,
  STARTING_CASH_STANDARD,
  UNMORTGAGE_RATE,
  WEATHER_IDS,
}
export type { BotProfile }

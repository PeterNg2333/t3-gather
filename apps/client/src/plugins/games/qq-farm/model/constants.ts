import { DATA_VALUES } from '@/shared/constants.ts'

const FARM_TUNING = {
  difficultyRatio: 1,
  roundSeconds: 30 * 60,
  seedCostRatio: 1,
} as const

const BASE_XP_PER_LEVEL = 180

const BASE_FERTILIZER_SECONDS = {
  normal: 10 * 60,
  fast: 30 * 60,
} as const

const scaleTime = (baseSeconds: number, ratio: number = FARM_TUNING.difficultyRatio): number =>
  baseSeconds <= 0 ? 0 : Math.max(10, Math.round(baseSeconds * ratio))

const scaleLevel = (baseLevel: number, ratio: number = FARM_TUNING.difficultyRatio): number =>
  Math.max(1, Math.ceil(baseLevel * ratio))

const scaleCost = (baseCost: number, ratio: number = FARM_TUNING.difficultyRatio): number =>
  baseCost <= 0 ? 0 : Math.max(1, Math.round(baseCost * ratio))

const FARM_PLUGIN_ID = 'qq-farm'
const FARM_DEFAULT_ROOM_ID = 'team-farm'
const FARM_ASSET_NAMESPACE = 'game:qq-farm'
const FARM_SCHEMA_VERSION = 1

const ROOM_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/

const PLOT_GRID = {
  columns: 6,
  rows: 4,
  totalPlots: 24,
  initialUnlockedPlots: 6,
} as const

const PLAYER_DEFAULTS = {
  startingCoins: 500,
  startingVouchers: 0,
  startingLevel: 1,
  startingXp: 0,
  startingRadishSeeds: 4,
  startingFlowerSeeds: 2,
  startingFertilizerNormal: 1,
} as const

const GROWTH_THRESHOLDS = {
  seedMaxProgress: 0.15,
  sproutMaxProgress: 0.45,
  regrowSproutMaxProgress: 0.35,
  dryTriggerProgress: 0.2,
  weedTriggerProgress: 0.35,
  pestTriggerProgress: 0.58,
  waterSpeedBonusRatio: 0.05,
} as const

const HAZARD_LIMITS = {
  maxWeedsPerPlot: 3,
  maxPestsPerPlot: 3,
  dryYieldPenalty: 0.1,
  weedYieldPenalty: 0.05,
  pestYieldPenalty: 0.08,
  maxTotalYieldPenalty: 0.5,
} as const

const buildFertilizerDurationsMs = (ratio: number = FARM_TUNING.difficultyRatio) => ({
  normalReductionMs: scaleTime(BASE_FERTILIZER_SECONDS.normal, ratio) * 1000,
  fastReductionMs: scaleTime(BASE_FERTILIZER_SECONDS.fast, ratio) * 1000,
})

const FERTILIZER_CONFIG = {
  ...buildFertilizerDurationsMs(FARM_TUNING.difficultyRatio),
  normalCoinCost: 150,
  fastCoinCost: 600,
  instantCoinCost: 2000,
} as const

const STEAL_CONFIG = {
  reserveRatio: 0.55,
  minOwnerReserve: 2,
  stealAmount: 1,
  stealXp: 2,
} as const

const GUARD_DOG_CONFIG = {
  shibaUnlockLevel: scaleLevel(4, FARM_TUNING.difficultyRatio),
  shibaCoinCost: scaleCost(2400, FARM_TUNING.difficultyRatio),
  foodCoinCost: 200,
  foodDurationMs: 12 * 60 * 60 * 1000,
  maxStackedDurationMs: 72 * 60 * 60 * 1000,
} as const

const GUARD_DOG_IDS = [
  'shiba',
  'spotted',
  'dachshund',
  'husky',
  'shepherd',
  'bulldog',
  'mastiff',
  'panda-guard',
] as const
const GUARD_DOG_CATALOG = {
  shiba: {
    level: 2,
    cost: 1000,
    catchChancePercent: 10,
    minimumBite: 1,
    biteMultiplier: 1,
  },
  spotted: {
    level: 6,
    cost: 3000,
    catchChancePercent: 15,
    minimumBite: 1,
    biteMultiplier: 1,
  },
  dachshund: {
    level: 10,
    cost: 6000,
    catchChancePercent: 18,
    minimumBite: 1,
    biteMultiplier: 1,
  },
  husky: {
    level: 14,
    cost: 10000,
    catchChancePercent: 20,
    minimumBite: 1,
    biteMultiplier: 1,
  },
  shepherd: {
    level: 25,
    cost: 22000,
    catchChancePercent: 24,
    minimumBite: 2,
    biteMultiplier: 1,
  },
  bulldog: {
    level: 45,
    cost: 55000,
    catchChancePercent: 28,
    minimumBite: 5,
    biteMultiplier: 1,
  },
  mastiff: {
    level: 65,
    cost: 120000,
    catchChancePercent: 34,
    minimumBite: 10,
    biteMultiplier: 1,
  },
  'panda-guard': {
    level: 85,
    cost: 250000,
    catchChancePercent: 40,
    minimumBite: 20,
    biteMultiplier: 1,
  },
} as const

const CARE_REWARDS = {
  plantXp: 2,
  ownerCareXp: 2,
  plowXp: 3,
  visitorHelpXp: 2,
  visitorHelpCoins: 1,
  dailyVisitorHelpCap: 150,
  dayMs: 86_400_000,
} as const

const PROGRESSION_CONFIG = {
  baseXpPerLevel: BASE_XP_PER_LEVEL,
  xpTierStep: 10,
  xpTierSlopes: [110, 240, 460, 820, 1350, 2100] as const,
  xpOverflowTierMultiplier: 1.35,
  minXpPerLevel: 20,
  levelUpCoinPerLevel: 150,
  maxActivityLogEntries: 20,
  activityLogMaxAgeMs: 7 * 86_400_000,
} as const

const ROOM_LIMITS = {
  maxPlayers: 50,
  maxNameLength: DATA_VALUES.displayNameMaxLength,
  maxLogMessageLength: 200,
} as const

const XP_EXCHANGE = { coinsPerXp: 2.5 } as const

export {
  CARE_REWARDS,
  BASE_FERTILIZER_SECONDS,
  BASE_XP_PER_LEVEL,
  FARM_ASSET_NAMESPACE,
  FARM_DEFAULT_ROOM_ID,
  FARM_PLUGIN_ID,
  FARM_SCHEMA_VERSION,
  FARM_TUNING,
  FERTILIZER_CONFIG,
  GROWTH_THRESHOLDS,
  GUARD_DOG_CONFIG,
  GUARD_DOG_IDS,
  GUARD_DOG_CATALOG,
  HAZARD_LIMITS,
  PLAYER_DEFAULTS,
  PLOT_GRID,
  PROGRESSION_CONFIG,
  ROOM_ID_PATTERN,
  ROOM_LIMITS,
  STEAL_CONFIG,
  XP_EXCHANGE,
  buildFertilizerDurationsMs,
  scaleCost,
  scaleLevel,
  scaleTime,
}

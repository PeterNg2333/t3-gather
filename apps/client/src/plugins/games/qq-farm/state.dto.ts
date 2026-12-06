import * as z from 'zod/mini'
import { CROP_IDS, SOIL_TIER_ORDER } from './catalog.ts'
import {
  FARM_DEFAULT_ROOM_ID,
  FARM_SCHEMA_VERSION,
  PLAYER_DEFAULTS,
  PLOT_GRID,
  ROOM_ID_PATTERN,
} from './constants.ts'
import type { CropId, DogBreed, FarmRoomState, PlayerFarm, PlotState, SoilTier } from './types.ts'

const CropIdSchema = z.enum(CROP_IDS as [CropId, ...CropId[]])
const SoilTierSchema = z.enum(SOIL_TIER_ORDER as [SoilTier, ...SoilTier[]])
const DogBreedSchema = z.enum(['none', 'shiba', 'spotted'] as [DogBreed, ...DogBreed[]])
const NonNegIntSchema = z.int().check(z.gte(0))

const PlotStateSchema = z.object({
  id: z.string(),
  index: NonNegIntSchema,
  unlocked: z.boolean(),
  soil: SoilTierSchema,
  cropId: z.nullable(CropIdSchema),
  season: NonNegIntSchema,
  plantedAt: NonNegIntSchema,
  withered: z.boolean(),
  reducedMs: NonNegIntSchema,
  normalFertUsed: z.boolean(),
  wateredAt: NonNegIntSchema,
  naturalWeedCleared: z.boolean(),
  naturalPestCleared: z.boolean(),
  sabotageWeeds: NonNegIntSchema,
  sabotagePests: NonNegIntSchema,
  sabotagedBy: z.record(z.string(), z.boolean()),
  stolenCount: NonNegIntSchema,
  stolenBy: z.record(z.string(), z.boolean()),
})

const ActivityEntrySchema = z.object({
  id: z.string(),
  at: NonNegIntSchema,
  kind: z.string(),
  actorUid: z.string(),
  actorName: z.string(),
  message: z.string(),
})

const PlayerFarmSchema = z.object({
  uid: z.string(),
  displayName: z.string(),
  coins: NonNegIntSchema,
  vouchers: NonNegIntSchema,
  xp: NonNegIntSchema,
  level: z.int().check(z.gte(1)),
  seeds: z.record(z.string(), NonNegIntSchema),
  barn: z.record(z.string(), NonNegIntSchema),
  items: z.object({
    fertilizerNormal: NonNegIntSchema,
    fertilizerFast: NonNegIntSchema,
    fertilizerInstant: NonNegIntSchema,
    dogFood: NonNegIntSchema,
  }),
  dog: z.object({
    breed: DogBreedSchema,
    fedUntil: NonNegIntSchema,
  }),
  dailyHelps: z.object({
    dayKey: NonNegIntSchema,
    count: NonNegIntSchema,
  }),
  t3Time: z.object({
    lastHeartbeatAt: NonNegIntSchema,
    accruedMs: NonNegIntSchema,
    dailyEarned: NonNegIntSchema,
    dailyDayKey: z.string(),
  }),
  plots: z.array(PlotStateSchema),
  log: z.array(ActivityEntrySchema),
})

const FarmRoomStateSchema = z.object({
  schemaVersion: z.literal(FARM_SCHEMA_VERSION),
  players: z.record(z.string(), PlayerFarmSchema),
})

const createEmptyCropRecord = (): Record<CropId, number> => ({
  radish: 0,
  carrot: 0,
  corn: 0,
  strawberry: 0,
  sunflower: 0,
  watermelon: 0,
  pumpkin: 0,
  rose: 0,
})

const createPlotState = (index: number, unlocked: boolean): PlotState => ({
  id: `plot-${index}`,
  index,
  unlocked,
  soil: 'ordinary',
  cropId: null,
  season: 0,
  plantedAt: 0,
  withered: false,
  reducedMs: 0,
  normalFertUsed: false,
  wateredAt: 0,
  naturalWeedCleared: false,
  naturalPestCleared: false,
  sabotageWeeds: 0,
  sabotagePests: 0,
  sabotagedBy: {},
  stolenCount: 0,
  stolenBy: {},
})

const utcDateKey = (now: number): string => new Date(Math.max(0, now)).toISOString().slice(0, 10)

const createNewPlayerFarm = (uid: string, displayName: string, now = 0): PlayerFarm => {
  const seeds = createEmptyCropRecord()
  seeds.radish = PLAYER_DEFAULTS.startingRadishSeeds

  return {
    uid,
    displayName,
    coins: PLAYER_DEFAULTS.startingCoins,
    vouchers: PLAYER_DEFAULTS.startingVouchers,
    xp: PLAYER_DEFAULTS.startingXp,
    level: PLAYER_DEFAULTS.startingLevel,
    seeds,
    barn: createEmptyCropRecord(),
    items: {
      fertilizerNormal: PLAYER_DEFAULTS.startingFertilizerNormal,
      fertilizerFast: 0,
      fertilizerInstant: 0,
      dogFood: 0,
    },
    dog: {
      breed: 'none',
      fedUntil: 0,
    },
    dailyHelps: {
      dayKey: 0,
      count: 0,
    },
    t3Time: {
      lastHeartbeatAt: now,
      accruedMs: 0,
      dailyEarned: 0,
      dailyDayKey: utcDateKey(now),
    },
    plots: Array.from({ length: PLOT_GRID.totalPlots }, (_, index) =>
      createPlotState(index, index < PLOT_GRID.initialUnlockedPlots),
    ),
    log: [],
  }
}

const sanitizeRoomId = (roomId: string | undefined): string => {
  if (!roomId) {
    return FARM_DEFAULT_ROOM_ID
  }
  const trimmed = roomId.trim()
  if (ROOM_ID_PATTERN.test(trimmed)) {
    return trimmed
  }
  const cleaned = trimmed.replace(/[^A-Za-z0-9-]/g, '-').slice(0, 64)
  return cleaned.length > 0 ? cleaned : FARM_DEFAULT_ROOM_ID
}

const normalizeRoomState = (input: FarmRoomState | null): FarmRoomState => {
  if (input === null) {
    return { schemaVersion: FARM_SCHEMA_VERSION, players: {} }
  }
  const parsed = FarmRoomStateSchema.safeParse(input)
  if (!parsed.success) {
    throw new Error('This farm room requires a compatible QQ Farm version.')
  }
  return structuredClone(input)
}

export {
  FarmRoomStateSchema,
  createEmptyCropRecord,
  createNewPlayerFarm,
  createPlotState,
  normalizeRoomState,
  sanitizeRoomId,
  utcDateKey,
}

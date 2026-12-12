import * as z from 'zod/mini'
import type { Uid } from '@/kernel/sdk.ts'
import {
  FARM_DEFAULT_ROOM_ID,
  FARM_SCHEMA_VERSION,
  PLAYER_DEFAULTS,
  PLOT_GRID,
  ROOM_ID_PATTERN,
  ROOM_LIMITS,
} from './constants.ts'
import { CROP_CATALOG, CROP_IDS } from './crops.catalog.ts'
import { SOIL_TIER_ORDER } from './land.catalog.ts'
import { FarmProductionSchema } from './production.dto.ts'
import { migrateProduction } from './production-migration.helper.ts'
import { PRODUCT_IDS } from './workshop.catalog.ts'
import type { CropId, DogBreed, FarmRoomState, PlayerFarm, PlotState, SoilTier } from './types.ts'

const CropIdSchema = z.enum(CROP_IDS)
const SoilTierSchema = z.enum(SOIL_TIER_ORDER as [SoilTier, ...SoilTier[]])
const DogBreedSchema = z.enum(['none', 'shiba', 'spotted', 'husky'] as [DogBreed, ...DogBreed[]])
const NonNegIntSchema = z.int().check(z.gte(0))
const TrainingStateSchema = z.object({
  dayKey: NonNegIntSchema,
  count: z.int().check(z.gte(0), z.lte(6)),
  lastAt: NonNegIntSchema,
  sessionXp: NonNegIntSchema,
})
const FarmProgressSchema = z.object({
  xp: NonNegIntSchema,
  level: z.int().check(z.gte(1)),
  training: z.optional(TrainingStateSchema),
})
const FarmSocialSchema = z.object({
  visits: NonNegIntSchema,
  seenVisits: NonNegIntSchema,
  lastSeenAt: NonNegIntSchema,
})

const PlotStateSchema = z.object({
  id: z.string(),
  index: NonNegIntSchema,
  unlocked: z.boolean(),
  soil: SoilTierSchema,
  cropId: z.nullable(CropIdSchema),
  season: NonNegIntSchema,
  plantedAt: NonNegIntSchema,
  timingVersion: z.optional(z.literal(2)),
  withered: z.boolean(),
  reducedMs: NonNegIntSchema,
  normalFertUsed: z.boolean(),
  wateredAt: NonNegIntSchema,
  naturalWeedCleared: z.boolean(),
  naturalPestCleared: z.boolean(),
  sabotageWeeds: NonNegIntSchema,
  sabotagePests: NonNegIntSchema,
  sabotagedBySeats: NonNegIntSchema,
  stolenCount: NonNegIntSchema,
  stolenBySeats: NonNegIntSchema,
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
  seat: z.int().check(z.gte(0), z.lt(ROOM_LIMITS.maxPlayers)),
  displayName: z.string(),
  coins: NonNegIntSchema,
  vouchers: NonNegIntSchema,
  xp: NonNegIntSchema,
  level: z.int().check(z.gte(1)),
  trainingCredit: z.optional(
    NonNegIntSchema.check(z.lt(Math.max(...CROP_IDS.map((id) => CROP_CATALOG[id].sellPrice)))),
  ),
  farmTraining: z.optional(TrainingStateSchema),
  pastureProgress: z.optional(FarmProgressSchema),
  workshopProgress: z.optional(FarmProgressSchema),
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
  production: z.optional(FarmProductionSchema),
  social: z.optional(FarmSocialSchema),
})

const FarmRoomStateSchema = z.object({
  schemaVersion: z.literal(FARM_SCHEMA_VERSION),
  players: z.record(z.string(), PlayerFarmSchema),
  lastAction: z.optional(
    z.object({
      type: z.string(),
      ownerId: z.string(),
      plotIndex: z.int(),
      cropId: z.optional(z.nullable(CropIdSchema)),
      productId: z.optional(z.enum([...PRODUCT_IDS, 'milk'])),
    }),
  ),
})

const createEmptyCropRecord = (): Record<CropId, number> =>
  Object.fromEntries(CROP_IDS.map((id) => [id, 0])) as Record<CropId, number>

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
  sabotagedBySeats: 0,
  stolenCount: 0,
  stolenBySeats: 0,
})

const utcDateKey = (now: number): string => new Date(Math.max(0, now)).toISOString().slice(0, 10)

const createNewPlayerFarm = (uid: Uid, displayName: string, seat: number, now = 0): PlayerFarm => {
  const seeds = createEmptyCropRecord()
  seeds.radish = PLAYER_DEFAULTS.startingRadishSeeds
  seeds.cosmos = PLAYER_DEFAULTS.startingFlowerSeeds
  seeds.daisy = PLAYER_DEFAULTS.startingFlowerSeeds
  seeds.tulip = PLAYER_DEFAULTS.startingFlowerSeeds

  return {
    uid,
    seat,
    displayName,
    coins: PLAYER_DEFAULTS.startingCoins,
    vouchers: PLAYER_DEFAULTS.startingVouchers,
    xp: PLAYER_DEFAULTS.startingXp,
    level: PLAYER_DEFAULTS.startingLevel,
    pastureProgress: { xp: 0, level: 1 },
    workshopProgress: { xp: 0, level: 1 },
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

const admitPlayer = (
  state: FarmRoomState,
  uid: Uid,
  displayName: string,
  now: number,
): PlayerFarm => {
  const seat = Math.max(-1, ...Object.values(state.players).map((farm) => farm.seat)) + 1
  if (seat >= ROOM_LIMITS.maxPlayers) {
    throw new Error(`This farm room is full (${ROOM_LIMITS.maxPlayers} farms).`)
  }
  const farm = createNewPlayerFarm(uid, displayName, seat, now)
  state.players[uid] = farm
  return farm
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

const normalizeRoomState = (input: unknown, playerUid?: Uid, now = 0): FarmRoomState => {
  if (input === null) {
    return { schemaVersion: FARM_SCHEMA_VERSION, players: {} }
  }
  const parsed = FarmRoomStateSchema.safeParse(input)
  if (!parsed.success) {
    throw new Error('This farm room requires a compatible Farm version.')
  }
  const state = structuredClone(input) as FarmRoomState
  for (const [uid, farm] of Object.entries(state.players)) {
    if (uid !== playerUid) continue
    farm.pastureProgress ??= { xp: 0, level: 1 }
    farm.workshopProgress ??= { xp: 0, level: 1 }
    farm.seeds = { ...createEmptyCropRecord(), ...farm.seeds }
    farm.barn = { ...createEmptyCropRecord(), ...farm.barn }
    if (farm.production) farm.production = migrateProduction(farm.production, now)
  }
  return state
}

export {
  FarmRoomStateSchema,
  PlayerFarmSchema,
  admitPlayer,
  createEmptyCropRecord,
  createNewPlayerFarm,
  createPlotState,
  normalizeRoomState,
  sanitizeRoomId,
  utcDateKey,
}

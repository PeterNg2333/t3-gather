import * as z from 'zod/mini'
import { FARM_SCHEMA_VERSION, ROOM_LIMITS } from './constants.ts'
import { CROP_IDS } from './crops.catalog.ts'
import { FarmBankSchema } from './bank.dto.ts'
import { FarmProductionSchema } from './production.dto.ts'
import {
  MAX_OWNED_DOGS,
  TRAINING_CREDIT_FLOOR,
  nonNegInt,
  timestampInt,
} from './schema-primitives.dto.ts'
import type {
  ActiveDogBreed,
  ActivityKind,
  DogBreed,
  FarmAction,
  FarmRoomState,
  PlayerFarm,
  SoilTier,
} from './types.ts'
import { PRODUCT_IDS } from './workshop.catalog.ts'

const MAX_TRAINING_CREDIT = TRAINING_CREDIT_FLOOR
const SOIL_TIERS: [SoilTier, ...SoilTier[]] = [
  'ordinary',
  'red',
  'black',
  'gold',
  'amethyst',
  'sapphire',
]

const CropIdSchema = z.enum(CROP_IDS)
const SoilTierSchema = z.enum(SOIL_TIERS)
const ActiveDogBreedSchema = z.enum([
  'shiba',
  'spotted',
  'dachshund',
  'husky',
  'shepherd',
  'bulldog',
  'mastiff',
  'panda-guard',
] as [ActiveDogBreed, ...ActiveDogBreed[]])
const DogBreedSchema = z.enum([
  'none',
  'shiba',
  'spotted',
  'dachshund',
  'husky',
  'shepherd',
  'bulldog',
  'mastiff',
  'panda-guard',
] as [DogBreed, ...DogBreed[]])

const TrainingStateSchema = z.object({
  dayKey: timestampInt,
  count: nonNegInt(6),
  lastAt: timestampInt,
  sessionXp: timestampInt,
})

const FarmProgressSchema = z.object({
  xp: timestampInt,
  level: nonNegInt().check(z.gte(1)),
  training: z.optional(TrainingStateSchema),
})

const FarmSocialSchema = z.object({
  visits: timestampInt,
  seenVisits: timestampInt,
  lastSeenAt: timestampInt,
})

const PlotStateSchema = z.object({
  id: z.string(),
  index: timestampInt,
  unlocked: z.boolean(),
  soil: SoilTierSchema,
  cropId: z.nullable(CropIdSchema),
  season: timestampInt,
  plantedAt: timestampInt,
  timingVersion: z.optional(z.literal(2)),
  withered: z.boolean(),
  reducedMs: timestampInt,
  normalFertUsed: z.boolean(),
  catalystUsed: z.optional(z.boolean()),
  wateredAt: timestampInt,
  naturalWeedCleared: z.boolean(),
  naturalPestCleared: z.boolean(),
  sabotageWeeds: timestampInt,
  sabotagePests: timestampInt,
  sabotagedBySeats: timestampInt,
  stolenCount: timestampInt,
  stolenBySeats: timestampInt,
})

const ActivityEntrySchema = z.object({
  id: z.string(),
  at: timestampInt,
  kind: z.string() as z.ZodMiniType<ActivityKind>,
  actorUid: z.string(),
  actorName: z.string(),
  message: z.string(),
})

const PLAYER_FARM_PART_SHAPE = {
  uid: z.string(),
  seat: z.int().check(z.gte(0), z.lt(ROOM_LIMITS.maxPlayers)),
  displayName: z.string(),
  xp: timestampInt,
  level: nonNegInt().check(z.gte(1)),
  trainingCredit: z.optional(nonNegInt().check(z.lt(MAX_TRAINING_CREDIT))),
  farmTraining: z.optional(TrainingStateSchema),
  pastureProgress: z.optional(FarmProgressSchema),
  workshopProgress: z.optional(FarmProgressSchema),
  seeds: z.record(z.string(), timestampInt),
  barn: z.record(z.string(), timestampInt),
  items: z.object({
    fertilizerNormal: timestampInt,
    fertilizerFast: timestampInt,
    fertilizerInstant: timestampInt,
    dogFood: timestampInt,
  }),
  dog: z.object({
    breed: DogBreedSchema,
    fedUntil: timestampInt,
    ownedBreeds: z.optional(
      z.array(ActiveDogBreedSchema).check(
        z.maxLength(MAX_OWNED_DOGS),
        z.refine((values) => new Set(values).size === values.length),
      ),
    ),
  }),
  dailyHelps: z.object({
    dayKey: timestampInt,
    count: timestampInt,
  }),
  t3Time: z.object({
    lastHeartbeatAt: timestampInt,
    accruedMs: timestampInt,
    dailyEarned: timestampInt,
    dailyDayKey: z.string(),
  }),
  plots: z.array(PlotStateSchema),
  log: z.array(ActivityEntrySchema),
  production: z.optional(FarmProductionSchema),
  social: z.optional(FarmSocialSchema),
  bank: z.optional(FarmBankSchema),
}

const PlayerFarmSchema: z.ZodMiniType<PlayerFarm> = z.object({
  ...PLAYER_FARM_PART_SHAPE,
  coins: timestampInt,
  vouchers: timestampInt,
})

const FarmRoomStateSchema: z.ZodMiniType<FarmRoomState> = z.object({
  schemaVersion: z.literal(FARM_SCHEMA_VERSION),
  players: z.record(z.string(), PlayerFarmSchema),
  lastAction: z.optional(
    z.object({
      type: z.string() as z.ZodMiniType<FarmAction['type']>,
      ownerId: z.string(),
      plotIndex: z.int(),
      cropId: z.optional(z.nullable(CropIdSchema)),
      productId: z.optional(z.enum([...PRODUCT_IDS, 'milk'])),
    }),
  ),
})

export { FarmRoomStateSchema, MAX_TRAINING_CREDIT, PLAYER_FARM_PART_SHAPE, PlayerFarmSchema }

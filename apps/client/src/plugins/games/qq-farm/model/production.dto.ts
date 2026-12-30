import * as z from 'zod/mini'
import { CROP_IDS } from './crops.catalog.ts'
import { DECORATION_IDS } from './decorations.catalog.ts'
import { CROP_MUTATION_IDS } from './mutation.catalog.ts'
// @bypass maintainable/save-limit-tracks-balance -- animal species enclosure, maxCycles, and legacy/v2 cycle times are validated alongside migrateStoredFarmPart clamping
import {
  ANIMAL_BALANCE_V2,
  ANIMAL_CATALOG,
  ANIMAL_IDS,
  BYPRODUCT_IDS,
  LEGACY_ANIMAL_TIMES,
} from './pasture.catalog.ts'
import { FISH_IDS } from './pond.catalog.ts'
import {
  EXPEDITION_BONUS_ITEM_IDS,
  EXPEDITION_COMPANION_IDS,
  EXPEDITION_SATCHEL_IDS,
  EXPEDITION_ZONE_IDS,
  RELIC_IDS,
  WISH_ITEM_IDS,
} from './sanctuary.catalog.ts'
import {
  ENCLOSURE_SLOTS_BY_LEVEL,
  FODDER_SCALE_STORED,
  FODDER_UNIT_STORED,
  HOUR_MS,
  MAX_ANIMALS,
  MAX_APIARY_LEVEL,
  MAX_DAILY_BLESS,
  MAX_DAILY_WISH_BLESS_GIVEN,
  MAX_DECORATIONS,
  MAX_ENCLOSURE_LEVEL,
  MAX_EXPEDITION_COMPLETED,
  MAX_EXPEDITION_POSTCARDS,
  MAX_MACHINES,
  MAX_MUTATION_COUNT,
  MAX_MUTATION_ITEMS,
  MAX_PINECONES,
  MAX_POND_LEVEL,
  MAX_POND_SLOTS,
  MAX_RELIC_DUPLICATES,
  MAX_RELIC_SHOWCASE,
  MAX_RELIC_STARS,
  MAX_STORED_FED_MS,
  MAX_WEIGHT_TENTHS,
  MAX_WISH_BLESSINGS,
  bitmaskInt,
  nonNegInt,
  seatMaskInt,
  stockInt,
  timestampInt,
} from './schema-primitives.dto.ts'
import type { AnimalId, FarmProduction } from './types.ts'
import { PRODUCT_IDS, RECIPE_IDS } from './workshop.catalog.ts'

const optionalStocks = <T extends string>(ids: readonly T[]) =>
  Object.fromEntries(ids.map((id) => [id, z.optional(stockInt)])) as Record<
    T,
    z.ZodMiniOptional<typeof stockInt>
  >

const animalCycleLimit = (animal: { species: AnimalId; timingVersion?: 2 }): number =>
  animal.timingVersion === 2
    ? ANIMAL_BALANCE_V2[animal.species].cycleHours * HOUR_MS
    : LEGACY_ANIMAL_TIMES[animal.species].cycleMs

const AnimalSlotFieldsSchema = z.object({
  id: z.string().check(z.minLength(1), z.maxLength(80)),
  species: z.enum(ANIMAL_IDS),
  enclosure: z.enum(['nest', 'pen']),
  placedAt: timestampInt,
  timingVersion: z.optional(z.literal(2)),
  lastProducedAt: timestampInt,
  cyclesDone: nonNegInt(6),
  readyBatches: nonNegInt(6),
  stolenBySeats: seatMaskInt,
  fedMs: z.optional(nonNegInt(MAX_STORED_FED_MS)),
  stolenCount: z.optional(nonNegInt(6)),
  giant: z.optional(z.boolean()),
  weightTenths: z.optional(nonNegInt(MAX_WEIGHT_TENTHS).check(z.gte(1))),
  blessedBySeats: z.optional(seatMaskInt),
})

const isValidAnimalSlot = (value: z.infer<typeof AnimalSlotFieldsSchema>): boolean => {
  const spec = ANIMAL_CATALOG[value.species]
  const validCycles = value.cyclesDone <= spec.maxCycles && value.readyBatches <= value.cyclesDone
  const validFeeding = (value.fedMs ?? 0) < animalCycleLimit(value)
  const validTheft = (value.stolenCount ?? 0) <= value.readyBatches
  return value.enclosure === spec.enclosure && validCycles && validFeeding && validTheft
}

const AnimalSlotSchema = AnimalSlotFieldsSchema.check(z.refine(isValidAnimalSlot))

const MachineSlotSchema = z.object({
  slot: nonNegInt(MAX_MACHINES - 1),
  recipeId: z.enum(RECIPE_IDS),
  readyAt: timestampInt,
})

const PondFishSlotSchema = z.object({
  slot: nonNegInt(MAX_POND_SLOTS - 1),
  fishId: z.enum(FISH_IDS),
  placedAt: timestampInt,
  timingVersion: z.optional(z.literal(2)),
  stolenCount: nonNegInt(2),
  stolenBySeats: seatMaskInt,
})

const CheckInSchema = z.object({
  lastDayKey: timestampInt,
  streak: nonNegInt(7).check(z.gte(1)),
})

const DailyQuestsSchema = z.object({
  dayKey: timestampInt,
  harvested: timestampInt,
  cared: timestampInt,
  crafted: timestampInt,
  claimedMask: nonNegInt(7),
  pastureCollected: z.optional(timestampInt),
  hazardsCleared: z.optional(timestampInt),
  ordersCompleted: z.optional(timestampInt),
  helped: z.optional(timestampInt),
  helpedBySeats: z.optional(seatMaskInt),
})

const GiantRecordSchema = z.object({
  species: z.enum(ANIMAL_IDS),
  weightTenths: nonNegInt(MAX_WEIGHT_TENTHS).check(z.gte(1)),
  at: timestampInt,
})

const FarmMutationSchema = z.object({
  pinecones: nonNegInt(MAX_PINECONES),
  catalysts: nonNegInt(MAX_MUTATION_ITEMS),
  giantCharms: nonNegInt(MAX_MUTATION_ITEMS),
  cropMutatedTotal: nonNegInt(MAX_MUTATION_COUNT),
  variantCounts: z.partialRecord(z.enum(CROP_MUTATION_IDS), nonNegInt(MAX_MUTATION_COUNT)),
  giantRecord: z.optional(GiantRecordSchema),
  dailyBlessDayKey: z.optional(timestampInt),
  dailyBlessCount: z.optional(nonNegInt(MAX_DAILY_BLESS)),
})

const ActiveExpeditionSchema = z.object({
  zoneId: z.enum(EXPEDITION_ZONE_IDS),
  companion: z.enum(EXPEDITION_COMPANION_IDS),
  satchelId: z.enum(EXPEDITION_SATCHEL_IDS),
  startedAt: timestampInt,
  returnsAt: timestampInt,
  cropId: z.optional(z.enum(CROP_IDS)),
  productId: z.optional(z.enum(PRODUCT_IDS)),
})

const ExpeditionPostcardSchema = z.object({
  id: z.string().check(z.minLength(1), z.maxLength(32)),
  at: timestampInt,
  zoneId: z.enum(EXPEDITION_ZONE_IDS),
  companion: z.enum(EXPEDITION_COMPANION_IDS),
  satchelId: z.enum(EXPEDITION_SATCHEL_IDS),
  pinecones: nonNegInt(MAX_PINECONES),
  coins: timestampInt,
  relicId: z.optional(z.enum(RELIC_IDS)),
  seedId: z.optional(z.enum(CROP_IDS)),
  bonusItem: z.optional(z.enum(EXPEDITION_BONUS_ITEM_IDS)),
})

const FarmExpeditionSchema = z.object({
  active: z.nullable(ActiveExpeditionSchema),
  completedCount: nonNegInt(MAX_EXPEDITION_COMPLETED),
  postcards: z.array(ExpeditionPostcardSchema).check(z.maxLength(MAX_EXPEDITION_POSTCARDS)),
})

const FarmWishingTreeSchema = z.object({
  dayKey: timestampInt,
  wishId: z.nullable(z.enum(WISH_ITEM_IDS)),
  wishSetAt: timestampInt,
  blessCount: nonNegInt(MAX_WISH_BLESSINGS),
  blessedBySeats: seatMaskInt,
  claimed: z.boolean(),
  dailyBlessGivenDayKey: timestampInt,
  dailyBlessGivenCount: nonNegInt(MAX_DAILY_WISH_BLESS_GIVEN),
})

const RelicRecordSchema = z.object({
  stars: nonNegInt(MAX_RELIC_STARS).check(z.gte(1)),
  duplicates: nonNegInt(MAX_RELIC_DUPLICATES),
  foundAt: timestampInt,
})

const FarmGallerySchema = z.object({
  relics: z.partialRecord(z.enum(RELIC_IDS), RelicRecordSchema),
  showcase: z.array(z.enum(RELIC_IDS)).check(
    z.maxLength(MAX_RELIC_SHOWCASE),
    z.refine((values) => new Set(values).size === values.length),
  ),
})

const FarmApiarySchema = z.object({
  level: nonNegInt(MAX_APIARY_LEVEL),
  lastCollectedAt: timestampInt,
  honey: stockInt,
  royalJelly: stockInt,
})

const FarmSanctuarySchema = z.object({
  expedition: z.optional(FarmExpeditionSchema),
  wishingTree: z.optional(FarmWishingTreeSchema),
  gallery: z.optional(FarmGallerySchema),
  apiary: z.optional(FarmApiarySchema),
})

const LEGACY_PRODUCTION_SHAPE = {
  cow: z.boolean(),
  cat: z.boolean(),
  fedUntil: timestampInt,
  milkReadyAt: timestampInt,
  milk: stockInt,
  catPettedAt: timestampInt,
  workshop: nonNegInt(MAX_MACHINES),
  job: z.nullable(
    z.object({ recipeId: z.enum(['cream', 'jam', 'bouquet']), readyAt: timestampInt }),
  ),
  products: z.object({
    ...optionalStocks(PRODUCT_IDS),
    cream: stockInt,
    jam: stockInt,
    bouquet: stockInt,
  }),
  fish: z.object({
    ...optionalStocks(FISH_IDS),
    carp: stockInt,
    trout: stockInt,
    koi: stockInt,
  }),
  fishBook: bitmaskInt(FISH_IDS.length),
  casts: nonNegInt(1_000_000),
  nextFishingAt: timestampInt,
  decorations: z.array(z.enum(DECORATION_IDS)).check(
    z.maxLength(MAX_DECORATIONS),
    z.refine((values) => new Set(values).size === values.length),
  ),
}

const OVERHAUL_PRODUCTION_SHAPE = {
  nestLevel: z.optional(nonNegInt(MAX_ENCLOSURE_LEVEL).check(z.gte(1))),
  penLevel: z.optional(nonNegInt(MAX_ENCLOSURE_LEVEL).check(z.gte(1))),
  fodder: z.optional(nonNegInt(1000)),
  fodderUsed: z.optional(nonNegInt(FODDER_UNIT_STORED - 1)),
  fodderScale: z.optional(z.literal(FODDER_SCALE_STORED)),
  troughUpdatedAt: z.optional(timestampInt),
  poop: z.optional(stockInt),
  poopClearedAt: z.optional(timestampInt),
  mosquitoClearedAt: z.optional(timestampInt),
  animals: z.optional(z.array(AnimalSlotSchema).check(z.maxLength(MAX_ANIMALS))),
  animalSeq: z.optional(timestampInt),
  byproducts: z.optional(z.partialRecord(z.enum(BYPRODUCT_IDS), stockInt)),
  machines: z.optional(z.array(MachineSlotSchema).check(z.maxLength(MAX_MACHINES))),
  orderGenerations: z.optional(z.array(nonNegInt(1_000_000)).check(z.length(3))),
  ordersDayKey: z.optional(timestampInt),
  ordersCompletedToday: z.optional(nonNegInt(10)),
  orderRefreshAt: z.optional(timestampInt),
  pondLevel: z.optional(nonNegInt(MAX_POND_LEVEL).check(z.gte(1))),
  pondSlots: z.optional(z.array(PondFishSlotSchema).check(z.maxLength(MAX_POND_SLOTS))),
  cropBook: z.optional(bitmaskInt(CROP_IDS.length)),
  animalBook: z.optional(bitmaskInt(ANIMAL_IDS.length)),
  recipeBook: z.optional(bitmaskInt(RECIPE_IDS.length)),
  bookRewards: z.optional(nonNegInt(15)),
  checkIn: z.optional(CheckInSchema),
  dailyQuests: z.optional(DailyQuestsSchema),
  mutation: z.optional(FarmMutationSchema),
  sanctuary: z.optional(FarmSanctuarySchema),
}

const FarmProductionFieldsSchema = z.object({
  ...LEGACY_PRODUCTION_SHAPE,
  ...OVERHAUL_PRODUCTION_SHAPE,
})

const validFodderUse = (value: { fodder?: number; fodderUsed?: number; fodderScale?: number }) => {
  const used = value.fodderUsed ?? 0
  const unit =
    value.fodderScale === FODDER_SCALE_STORED
      ? FODDER_UNIT_STORED
      : FODDER_UNIT_STORED / FODDER_SCALE_STORED
  return used < unit && (value.fodder !== 0 || used === 0)
}

const isValidProduction = (value: z.infer<typeof FarmProductionFieldsSchema>): boolean => {
  const animals = value.animals ?? []
  const machines = value.machines ?? []
  const pond = value.pondSlots ?? []
  const nestCapacity = ENCLOSURE_SLOTS_BY_LEVEL[(value.nestLevel ?? 1) - 1] ?? 0
  const penCapacity = ENCLOSURE_SLOTS_BY_LEVEL[(value.penLevel ?? 1) - 1] ?? 0
  const validAnimals =
    new Set(animals.map((entry) => entry.id)).size === animals.length &&
    animals.filter((entry) => entry.enclosure === 'nest').length <= nestCapacity &&
    animals.filter((entry) => entry.enclosure === 'pen').length <= penCapacity
  const validMachines =
    new Set(machines.map((entry) => entry.slot)).size === machines.length &&
    machines.every((entry) => entry.slot < value.workshop)
  const validPond =
    new Set(pond.map((entry) => entry.slot)).size === pond.length &&
    pond.every((entry) => entry.slot < (value.pondLevel ?? 1) * 2)
  return validFodderUse(value) && validAnimals && validMachines && validPond
}

const FarmProductionSchema: z.ZodMiniType<FarmProduction> = FarmProductionFieldsSchema.check(
  z.refine(isValidProduction),
)

export { FarmProductionSchema }

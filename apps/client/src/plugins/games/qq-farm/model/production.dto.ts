import * as z from 'zod/mini'
import { DECORATION_IDS } from './decorations.catalog.ts'
import {
  ANIMAL_BALANCE_V2,
  ANIMAL_CATALOG,
  ANIMAL_IDS,
  BYPRODUCT_IDS,
  ENCLOSURE_UPGRADES,
  FODDER_SCALE,
  FODDER_UNIT,
  LEGACY_ANIMAL_TIMES,
  PASTURE_LIMITS,
} from './pasture.catalog.ts'
import { FISH_IDS } from './pond.catalog.ts'
import { RECIPE_IDS } from './workshop.catalog.ts'

const integer = (max: number = Number.MAX_SAFE_INTEGER) => z.int().check(z.gte(0), z.lte(max))
const stock = integer(999)
const timestamp = integer()
const seatMask = integer(2 ** 50 - 1)
const animal = z
  .object({
    id: z.string().check(z.minLength(1), z.maxLength(80)),
    species: z.enum(ANIMAL_IDS),
    enclosure: z.enum(['nest', 'pen']),
    placedAt: timestamp,
    timingVersion: z.optional(z.literal(2)),
    lastProducedAt: timestamp,
    cyclesDone: integer(6),
    readyBatches: integer(6),
    stolenBySeats: seatMask,
    fedMs: z.optional(integer(172_800_000)),
    stolenCount: z.optional(integer(6)),
  })
  .check(
    z.refine((value) => {
      const spec = ANIMAL_CATALOG[value.species]
      return (
        value.enclosure === spec.enclosure &&
        value.cyclesDone <= spec.maxCycles &&
        value.readyBatches <= value.cyclesDone &&
        (value.fedMs ?? 0) <
          (value.timingVersion === 2
            ? ANIMAL_BALANCE_V2[value.species].cycleHours * 3_600_000
            : LEGACY_ANIMAL_TIMES[value.species].cycleMs) &&
        (value.stolenCount ?? 0) <= value.readyBatches
      )
    }),
  )
const machine = z.object({ slot: integer(5), recipeId: z.enum(RECIPE_IDS), readyAt: timestamp })
const fishSlot = z.object({
  slot: integer(5),
  fishId: z.enum(FISH_IDS),
  placedAt: timestamp,
  timingVersion: z.optional(z.literal(2)),
  stolenCount: integer(2),
  stolenBySeats: seatMask,
})
const validFodderUse = (value: { fodder?: number; fodderUsed?: number; fodderScale?: number }) => {
  const used = value.fodderUsed ?? 0
  const unit = value.fodderScale === FODDER_SCALE ? FODDER_UNIT : FODDER_UNIT / FODDER_SCALE
  return used < unit && (value.fodder !== 0 || used === 0)
}
const FarmProductionSchema = z
  .object({
    cow: z.boolean(),
    cat: z.boolean(),
    fedUntil: timestamp,
    milkReadyAt: timestamp,
    milk: stock,
    catPettedAt: timestamp,
    workshop: integer(6),
    job: z.nullable(
      z.object({ recipeId: z.enum(['cream', 'jam', 'bouquet']), readyAt: timestamp }),
    ),
    products: z.object({
      cream: stock,
      jam: stock,
      bouquet: stock,
      'cheese-cake': z.optional(stock),
      'knit-scarf': z.optional(stock),
      'truffle-pasta': z.optional(stock),
      'carp-soup': z.optional(stock),
      'koi-bowl': z.optional(stock),
      'grilled-trout': z.optional(stock),
      'smoked-catfish': z.optional(stock),
      'reef-tank': z.optional(stock),
      'seafood-rice': z.optional(stock),
      'dragon-tank': z.optional(stock),
      'royal-feast': z.optional(stock),
    }),
    fish: z.object({
      carp: stock,
      trout: stock,
      koi: stock,
      crab: z.optional(stock),
      salmon: z.optional(stock),
      goldfish: z.optional(stock),
      discus: z.optional(stock),
      catfish: z.optional(stock),
      clownfish: z.optional(stock),
      arowana: z.optional(stock),
    }),
    fishBook: integer(2 ** FISH_IDS.length - 1),
    casts: integer(1_000_000),
    nextFishingAt: timestamp,
    decorations: z.array(z.enum(DECORATION_IDS)).check(
      z.maxLength(6),
      z.refine((values) => new Set(values).size === values.length),
    ),
    nestLevel: z.optional(integer(ENCLOSURE_UPGRADES.nest.length).check(z.gte(1))),
    penLevel: z.optional(integer(ENCLOSURE_UPGRADES.pen.length).check(z.gte(1))),
    fodder: z.optional(integer(1000)),
    fodderUsed: z.optional(integer(FODDER_UNIT - 1)),
    fodderScale: z.optional(z.literal(FODDER_SCALE)),
    troughUpdatedAt: z.optional(timestamp),
    poop: z.optional(stock),
    poopClearedAt: z.optional(timestamp),
    mosquitoClearedAt: z.optional(timestamp),
    animals: z.optional(z.array(animal).check(z.maxLength(PASTURE_LIMITS.animals))),
    animalSeq: z.optional(integer()),
    byproducts: z.optional(z.partialRecord(z.enum(BYPRODUCT_IDS), stock)),
    machines: z.optional(z.array(machine).check(z.maxLength(6))),
    orderGenerations: z.optional(z.array(integer(1_000_000)).check(z.length(3))),
    ordersDayKey: z.optional(integer()),
    ordersCompletedToday: z.optional(integer(10)),
    orderRefreshAt: z.optional(timestamp),
    pondLevel: z.optional(integer(3).check(z.gte(1))),
    pondSlots: z.optional(z.array(fishSlot).check(z.maxLength(6))),
    cropBook: z.optional(integer(2 ** 24 - 1)),
    animalBook: z.optional(integer(2 ** ANIMAL_IDS.length - 1)),
    recipeBook: z.optional(integer(2 ** RECIPE_IDS.length - 1)),
    bookRewards: z.optional(integer(15)),
    checkIn: z.optional(z.object({ lastDayKey: integer(), streak: integer(7).check(z.gte(1)) })),
    dailyQuests: z.optional(
      z.object({
        dayKey: integer(),
        harvested: integer(),
        cared: integer(),
        crafted: integer(),
        claimedMask: integer(7),
        pastureCollected: z.optional(integer()),
        hazardsCleared: z.optional(integer()),
        ordersCompleted: z.optional(integer()),
        helped: z.optional(integer()),
        helpedBySeats: z.optional(seatMask),
      }),
    ),
  })
  .check(
    z.refine((value) => {
      const animals = value.animals ?? []
      const machines = value.machines ?? []
      const pond = value.pondSlots ?? []
      const validFodder = validFodderUse(value)
      const nestCapacity = ENCLOSURE_UPGRADES.nest[(value.nestLevel ?? 1) - 1]?.slots ?? 0
      const penCapacity = ENCLOSURE_UPGRADES.pen[(value.penLevel ?? 1) - 1]?.slots ?? 0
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
      return validFodder && validAnimals && validMachines && validPond
    }),
  )
export { FarmProductionSchema }

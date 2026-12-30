import * as z from 'zod/mini'

const HOUR_MS = 3_600_000
const MAX_STORED_FED_MS = 172_800_000
const TRAINING_CREDIT_FLOOR = 1_000
const MAX_ENCLOSURE_LEVEL = 9
const MAX_ANIMALS = 24
const MAX_MACHINES = 8
const MAX_POND_LEVEL = 6
const MAX_POND_SLOTS = 12
const MAX_DECORATIONS = 10
const MAX_OWNED_DOGS = 8
const MAX_PINECONES = 9_999
const MAX_MUTATION_ITEMS = 999
const MAX_MUTATION_COUNT = 1_000_000
const MAX_WEIGHT_TENTHS = 500_000
const MAX_DAILY_BLESS = 10
const FODDER_SCALE_STORED = 144
const FODDER_UNIT_STORED = 2_592_000_000
const ENCLOSURE_SLOTS_BY_LEVEL = [2, 4, 6, 7, 8, 9, 10, 11, 12] as const

const nonNegInt = (max: number = Number.MAX_SAFE_INTEGER) => z.int().check(z.gte(0), z.lte(max))
const stockInt = nonNegInt(999)
const timestampInt = nonNegInt()
const seatMaskInt = nonNegInt(2 ** 50 - 1)
const bitmaskInt = (count: number) => nonNegInt(2 ** count - 1)

export {
  ENCLOSURE_SLOTS_BY_LEVEL,
  FODDER_SCALE_STORED,
  FODDER_UNIT_STORED,
  HOUR_MS,
  MAX_ANIMALS,
  MAX_DAILY_BLESS,
  MAX_DECORATIONS,
  MAX_ENCLOSURE_LEVEL,
  MAX_MACHINES,
  MAX_MUTATION_COUNT,
  MAX_MUTATION_ITEMS,
  MAX_OWNED_DOGS,
  MAX_PINECONES,
  MAX_POND_LEVEL,
  MAX_POND_SLOTS,
  MAX_STORED_FED_MS,
  MAX_WEIGHT_TENTHS,
  TRAINING_CREDIT_FLOOR,
  bitmaskInt,
  nonNegInt,
  seatMaskInt,
  stockInt,
  timestampInt,
}

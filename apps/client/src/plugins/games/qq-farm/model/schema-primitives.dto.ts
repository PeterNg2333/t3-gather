import * as z from 'zod/mini'

const HOUR_MS = 3_600_000
const MAX_STORED_FED_MS = 172_800_000
const TRAINING_CREDIT_FLOOR = 1_000

const nonNegInt = (max: number = Number.MAX_SAFE_INTEGER) => z.int().check(z.gte(0), z.lte(max))
const stockInt = nonNegInt(999)
const timestampInt = nonNegInt()
const seatMaskInt = nonNegInt(2 ** 50 - 1)
const bitmaskInt = (count: number) => nonNegInt(2 ** count - 1)

export {
  HOUR_MS,
  MAX_STORED_FED_MS,
  TRAINING_CREDIT_FLOOR,
  bitmaskInt,
  nonNegInt,
  seatMaskInt,
  stockInt,
  timestampInt,
}

import { hasBit } from './bitmask.helper.ts'
import { CROP_CATALOG, CROP_IDS } from './crops.catalog.ts'
import { hashString, utcDayKey } from './growth.helper.ts'
import {
  ANIMAL_BASE_WEIGHT_TENTHS,
  CROP_MUTATION_CATALOG,
  CROP_MUTATION_IDS,
  GIANT_BLESS_THRESHOLDS,
  MUTATION_LIMITS,
  SOIL_MUTATION_CHANCE,
} from './mutation.catalog.ts'
import { hasSeat } from './seat.helper.ts'
import type {
  AnimalId,
  CropId,
  CropMutationId,
  FarmMutationState,
  FarmProduction,
  PastureAnimalSlot,
  PlayerFarm,
  PlotState,
  SoilTier,
  WeatherId,
} from './types.ts'
import { WEATHER_CATALOG } from './weather.catalog.ts'

interface MutationRollInput {
  plot: PlotState
  cropId: CropId
  season: number
  weather: WeatherId
  now: number
  resonanceBonus?: number
}

interface GiantLeaderboardEntry {
  uid: string
  displayName: string
  species: AnimalId
  weightTenths: number
  at: number
}

const createEmptyMutationState = (): FarmMutationState => ({
  pinecones: 0,
  catalysts: 0,
  giantCharms: 0,
  cropMutatedTotal: 0,
  variantCounts: {},
})

const mutationStateFor = (stock: FarmProduction): FarmMutationState => {
  if (!stock.mutation) {
    stock.mutation = createEmptyMutationState()
  }
  return stock.mutation
}

const readMutationState = (farm: PlayerFarm | undefined): FarmMutationState =>
  farm?.production?.mutation ?? createEmptyMutationState()

const addPinecones = (mutation: FarmMutationState, delta: number): number => {
  const before = mutation.pinecones
  mutation.pinecones = Math.max(0, Math.min(MUTATION_LIMITS.maxPinecones, before + delta))
  return mutation.pinecones - before
}

const effectiveMutationChance = (
  soil: SoilTier,
  weather: WeatherId,
  catalystUsed: boolean,
  resonanceBonus = 0,
): number => {
  const base = SOIL_MUTATION_CHANCE[soil] * WEATHER_CATALOG[weather].mutationMultiplier
  const boosted =
    (catalystUsed ? base + MUTATION_LIMITS.catalystBonusChance : base) + resonanceBonus
  return Math.min(MUTATION_LIMITS.maxChance, Math.max(0, boosted))
}

const variantWeight = (
  variant: CropMutationId,
  weather: WeatherId,
  catalystUsed: boolean,
): number => {
  let weight = CROP_MUTATION_CATALOG[variant].weight
  if (WEATHER_CATALOG[weather].favoredVariant === variant) {
    weight += MUTATION_LIMITS.favoredWeightBonus
  }
  if (catalystUsed && (variant === 'golden' || variant === 'rainbow')) {
    weight += MUTATION_LIMITS.catalystRareWeightBonus
  }
  return weight
}

const rollCropMutation = ({
  plot,
  cropId,
  season,
  weather,
  now,
  resonanceBonus = 0,
}: MutationRollInput): CropMutationId | null => {
  const catalystUsed = Boolean(plot.catalystUsed)
  const chance = effectiveMutationChance(plot.soil, weather, catalystUsed, resonanceBonus)
  const seed = `${plot.id}:${cropId}:${season}:${plot.plantedAt}:${weather}:${Number(catalystUsed)}:${Math.floor(now / 60_000)}`
  const roll = hashString(`mutation-hit:${seed}`) % 10_000
  if (roll >= Math.round(chance * 10_000)) return null
  const weights = CROP_MUTATION_IDS.map((id) => variantWeight(id, weather, catalystUsed))
  const total = weights.reduce((sum, value) => sum + value, 0)
  let cursor = hashString(`mutation-kind:${seed}`) % total
  for (let index = 0; index < CROP_MUTATION_IDS.length; index += 1) {
    if (cursor < weights[index]) return CROP_MUTATION_IDS[index]
    cursor -= weights[index]
  }
  return 'dewy'
}

const cropMutationPayout = (
  cropId: CropId,
  harvested: number,
  variant: CropMutationId,
  weather: WeatherId,
) => {
  const spec = CROP_MUTATION_CATALOG[variant]
  const bonusCoins = Math.max(
    1,
    Math.round(harvested * CROP_CATALOG[cropId].sellPrice * spec.bonusCoinRatio),
  )
  const pinecones = spec.pinecones + WEATHER_CATALOG[weather].bonusPinecones
  return { bonusCoins, pinecones }
}

const countSeatMask = (mask: number): number => {
  let remaining = Math.max(0, Math.floor(mask))
  let count = 0
  while (remaining > 0) {
    if (remaining % 2 === 1) count += 1
    remaining = Math.floor(remaining / 2)
  }
  return count
}

const canBlessAnimal = (animal: PastureAnimalSlot, visitorSeat: number | undefined): boolean =>
  visitorSeat !== undefined && !animal.giant && !hasSeat(animal.blessedBySeats ?? 0, visitorSeat)

const giantBlessChancePercent = (priorBlessings: number): number => {
  const clamped = Math.max(0, Math.min(GIANT_BLESS_THRESHOLDS.length - 1, priorBlessings))
  return GIANT_BLESS_THRESHOLDS[clamped]
}

const rollFriendBlessGiant = (
  animal: PastureAnimalSlot,
  visitorUid: string,
  now: number,
): boolean => {
  const prior = countSeatMask(animal.blessedBySeats ?? 0)
  const threshold = giantBlessChancePercent(prior)
  if (threshold >= 100) return true
  const roll = hashString(`giant-bless:${animal.id}:${animal.species}:${visitorUid}:${now}`) % 100
  return roll < threshold
}

const rollGiantWeightTenths = (species: AnimalId, seed: string): number => {
  const base = ANIMAL_BASE_WEIGHT_TENTHS[species]
  const scaleTenths =
    MUTATION_LIMITS.giantMinScaleTenths +
    (hashString(`giant-weight:${species}:${seed}`) % MUTATION_LIMITS.giantScaleSpanTenths)
  return Math.max(10, Math.round((base * scaleTenths) / 10))
}

const recordGiantWeight = (
  mutation: FarmMutationState,
  species: AnimalId,
  weightTenths: number,
  now: number,
): boolean => {
  if (mutation.giantRecord && mutation.giantRecord.weightTenths >= weightTenths) return false
  mutation.giantRecord = { species, weightTenths, at: now }
  return true
}

const formatWeightKg = (weightTenths: number): string => `${(weightTenths / 10).toFixed(1)} kg`

const dailyBlessUsed = (farm: PlayerFarm | undefined, now: number): number => {
  const mutation = readMutationState(farm)
  return mutation.dailyBlessDayKey === utcDayKey(now) ? (mutation.dailyBlessCount ?? 0) : 0
}

const pickRareSeedReward = (farm: PlayerFarm, seed: string): CropId => {
  const unlocked = CROP_IDS.filter((id) => CROP_CATALOG[id].unlockLevel <= farm.level)
  const book = farm.production?.cropBook ?? 0
  const missingWorkshop = unlocked.filter(
    (id) => CROP_CATALOG[id].source === 'workshop' && !hasBit(book, CROP_IDS.indexOf(id)),
  )
  const missingAny = unlocked.filter((id) => !hasBit(book, CROP_IDS.indexOf(id)))
  const workshopPool = unlocked.filter((id) => CROP_CATALOG[id].source === 'workshop')
  const highTier = [...unlocked]
    .sort((first, second) => CROP_CATALOG[second].unlockLevel - CROP_CATALOG[first].unlockLevel)
    .slice(0, 6)
  let pool: readonly CropId[] = highTier
  if (missingWorkshop.length > 0) pool = missingWorkshop
  else if (missingAny.length > 0) pool = missingAny
  else if (workshopPool.length > 0) pool = workshopPool
  return pool[hashString(`rat-seed:${seed}`) % pool.length] ?? 'radish'
}

const pastureGiantLeaderboard = (
  players: Readonly<Record<string, PlayerFarm>> | undefined,
): GiantLeaderboardEntry[] => {
  if (!players) return []
  return Object.values(players)
    .flatMap((farm) => {
      const record = farm.production?.mutation?.giantRecord
      if (!record) return []
      return [
        {
          uid: farm.uid,
          displayName: farm.displayName,
          species: record.species,
          weightTenths: record.weightTenths,
          at: record.at,
        },
      ]
    })
    .sort((first, second) => second.weightTenths - first.weightTenths || first.at - second.at)
}

export {
  addPinecones,
  canBlessAnimal,
  countSeatMask,
  createEmptyMutationState,
  cropMutationPayout,
  dailyBlessUsed,
  effectiveMutationChance,
  formatWeightKg,
  giantBlessChancePercent,
  mutationStateFor,
  pastureGiantLeaderboard,
  pickRareSeedReward,
  readMutationState,
  recordGiantWeight,
  rollCropMutation,
  rollFriendBlessGiant,
  rollGiantWeightTenths,
}
export type { GiantLeaderboardEntry, MutationRollInput }

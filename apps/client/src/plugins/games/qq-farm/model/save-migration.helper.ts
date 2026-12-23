import type { Uid } from '@/kernel/sdk.ts'
import { FARM_SCHEMA_VERSION, PLOT_GRID } from './constants.ts'
import {
  ANIMAL_BALANCE_V2,
  ANIMAL_CATALOG,
  BYPRODUCT_IDS,
  FODDER_SCALE,
  PASTURE_LIMITS,
} from './pasture.catalog.ts'
import { FISH_IDS } from './pond.catalog.ts'
import { HOUR_MS, MAX_STORED_FED_MS } from './schema-primitives.dto.ts'
import { FarmRoomStateSchema } from './state.dto.ts'
import { createEmptyCropRecord, createPlotState } from './state.helper.ts'
import type { AnimalId, FarmProduction, FarmRoomState } from './types.ts'
import { PRODUCT_IDS } from './workshop.catalog.ts'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isAnimalId = (value: unknown): value is AnimalId =>
  typeof value === 'string' && Object.hasOwn(ANIMAL_BALANCE_V2, value)

const clampAnimalFeeding = (animal: unknown): unknown => {
  if (!isRecord(animal) || animal.timingVersion !== 2 || !isAnimalId(animal.species)) return animal
  const { fedMs } = animal
  const cycleMs = ANIMAL_BALANCE_V2[animal.species].cycleHours * HOUR_MS
  if (
    typeof fedMs !== 'number' ||
    !Number.isSafeInteger(fedMs) ||
    fedMs < cycleMs ||
    fedMs > MAX_STORED_FED_MS
  ) {
    return animal
  }
  return { ...animal, fedMs: cycleMs - 1 }
}

const padPlots = (plots: unknown): unknown[] | null => {
  if (!Array.isArray(plots) || plots.length >= PLOT_GRID.totalPlots) return null
  return [
    ...plots,
    ...Array.from({ length: PLOT_GRID.totalPlots - plots.length }, (_, offset) =>
      createPlotState(plots.length + offset, false),
    ),
  ]
}

const migratePart = (input: unknown, padMissingPlots: boolean): unknown => {
  if (!isRecord(input)) return input
  const nextPlots = padMissingPlots ? padPlots(input.plots) : null
  let nextProduction: Record<string, unknown> | null = null
  if (isRecord(input.production) && Array.isArray(input.production.animals)) {
    const { animals } = input.production
    const clamped = animals.map(clampAnimalFeeding)
    if (clamped.some((animal, index) => animal !== animals[index])) {
      nextProduction = { ...input.production, animals: clamped }
    }
  }
  if (!nextPlots && !nextProduction) return input
  return {
    ...input,
    ...(nextPlots ? { plots: nextPlots } : {}),
    ...(nextProduction ? { production: nextProduction } : {}),
  }
}

const migrateStoredFarmPart = (input: unknown): unknown => migratePart(input, true)

const migrateStoredRoomState = (input: unknown, playerUid?: Uid): unknown => {
  if (!isRecord(input) || !isRecord(input.players)) return input
  let changed = false
  const players: Record<string, unknown> = {}
  for (const [uid, farm] of Object.entries(input.players)) {
    const next = migratePart(farm, playerUid !== undefined && uid === playerUid)
    if (next !== farm) changed = true
    players[uid] = next
  }
  return changed ? { ...input, players } : input
}

const nextAnimalSeq = (animals: readonly { id: string }[]): number =>
  Math.max(
    animals.length,
    ...animals.map((animal) => {
      const suffix = /^a-([0-9]+)$/.exec(animal.id)
      const value = suffix ? Number(suffix[1]) : -1
      return Number.isSafeInteger(value) && value < Number.MAX_SAFE_INTEGER ? value + 1 : 0
    }),
  )

const migrateProduction = (input: FarmProduction, now: number): FarmProduction => {
  const stock = structuredClone(input)
  if (stock.animals === undefined) {
    stock.animals = stock.cow
      ? [
          {
            id: 'a-0',
            species: 'cow',
            enclosure: 'pen',
            placedAt: Math.max(0, now - ANIMAL_CATALOG.cow.growMs),
            lastProducedAt: now,
            cyclesDone: 0,
            readyBatches: 0,
            stolenBySeats: 0,
          },
        ]
      : []
  }
  stock.nestLevel ??= 1
  stock.penLevel ??= 1
  stock.fodder ??= PASTURE_LIMITS.migrationFodder
  stock.fodderUsed ??= 0
  if (stock.fodderScale === undefined) {
    stock.fodderUsed = (stock.fodderUsed ?? 0) * FODDER_SCALE
    stock.fodderScale = FODDER_SCALE
  }
  stock.troughUpdatedAt ??= now
  stock.poop ??= 0
  stock.poopClearedAt ??= now
  stock.mosquitoClearedAt ??= now
  stock.animalSeq ??= nextAnimalSeq(stock.animals)
  stock.byproducts = {
    ...Object.fromEntries(BYPRODUCT_IDS.map((id) => [id, 0])),
    milk: stock.milk,
    ...stock.byproducts,
  }
  if (stock.machines === undefined) {
    stock.machines = stock.job ? [{ slot: 0, ...stock.job }] : []
    stock.job = null
  }
  stock.products = { ...Object.fromEntries(PRODUCT_IDS.map((id) => [id, 0])), ...stock.products }
  stock.fish = { ...Object.fromEntries(FISH_IDS.map((id) => [id, 0])), ...stock.fish }
  stock.pondLevel ??= 1
  stock.pondSlots ??= []
  stock.cropBook ??= 0
  stock.animalBook ??= stock.cow ? 2 ** 6 : 0
  stock.recipeBook ??= 0
  stock.orderGenerations ??= [0, 0, 0]
  stock.ordersDayKey ??= Math.floor(now / 86_400_000)
  stock.ordersCompletedToday ??= 0
  stock.orderRefreshAt ??= 0
  return stock
}

const normalizeRoomState = (input: unknown, playerUid?: Uid, now = 0): FarmRoomState => {
  if (input === null) {
    return { schemaVersion: FARM_SCHEMA_VERSION, players: {} }
  }
  const migrated = migrateStoredRoomState(input, playerUid)
  const parsed = FarmRoomStateSchema.safeParse(migrated)
  if (!parsed.success) {
    throw new Error('This farm room requires a compatible Farm version.')
  }
  const state = structuredClone(migrated) as FarmRoomState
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

export { migrateProduction, migrateStoredFarmPart, migrateStoredRoomState, normalizeRoomState }

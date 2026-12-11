import { ANIMAL_CATALOG, BYPRODUCT_IDS, FODDER_SCALE, PASTURE_LIMITS } from './pasture.catalog.ts'
import { FISH_IDS } from './pond.catalog.ts'
import { PRODUCT_IDS } from './workshop.catalog.ts'
import type { FarmProduction } from './types.ts'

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
  stock.animalSeq ??= Math.max(
    stock.animals.length,
    ...stock.animals.map((animal) => {
      const suffix = /^a-([0-9]+)$/.exec(animal.id)
      const value = suffix ? Number(suffix[1]) : -1
      return Number.isSafeInteger(value) && value < Number.MAX_SAFE_INTEGER ? value + 1 : 0
    }),
  )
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
export { migrateProduction }

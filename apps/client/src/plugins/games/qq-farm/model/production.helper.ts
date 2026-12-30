import { ANIMAL_CATALOG } from './pasture.catalog.ts'
import { MUTATION_LIMITS } from './mutation.catalog.ts'
import { createProduction, REQUIRED_PRODUCTION_FIELDS } from './production.catalog.ts'
import { migrateProduction } from './save-migration.helper.ts'
import type { ByproductId, FarmProduction, PastureAnimalSlot, PlayerFarm } from './types.ts'

type ReadyProduction = FarmProduction &
  Required<Pick<FarmProduction, (typeof REQUIRED_PRODUCTION_FIELDS)[number]>>
const productionFor = (farm: PlayerFarm, now: number): ReadyProduction => {
  const current = farm.production
  if (!current || REQUIRED_PRODUCTION_FIELDS.some((key) => current[key] === undefined))
    farm.production = migrateProduction(current ?? createProduction(), now)
  return farm.production as ReadyProduction
}
const wholeQuantity = (value: number, max = 999): number => {
  if (!Number.isSafeInteger(value) || value <= 0 || value > max)
    throw new Error('Choose a valid quantity.')
  return value
}
const addStock = (current: number, extra: number): number => {
  const next = current + extra
  if (!Number.isSafeInteger(next) || next < 0 || next > 999)
    throw new Error('Storage is full. Sell some stock first.')
  return next
}
const byproductCount = (stock: FarmProduction, id: ByproductId): number =>
  id === 'milk' ? stock.milk : (stock.byproducts?.[id] ?? 0)
const setByproduct = (stock: ReadyProduction, id: ByproductId, quantity: number): void => {
  stock.byproducts[id] = quantity
  if (id === 'milk') stock.milk = quantity
}
const pastureYield = (animal: PastureAnimalSlot): number => {
  const base = animal.readyBatches * ANIMAL_CATALOG[animal.species].batchQty
  const boosted = animal.giant ? Math.ceil(base * MUTATION_LIMITS.giantYieldMultiplier) : base
  return Math.max(0, boosted - (animal.stolenCount ?? 0))
}
const pastureYieldFits = (stock: FarmProduction, animal: PastureAnimalSlot): boolean =>
  byproductCount(stock, ANIMAL_CATALOG[animal.species].byproductId) + pastureYield(animal) <= 999
export {
  productionFor,
  wholeQuantity,
  addStock,
  byproductCount,
  setByproduct,
  pastureYield,
  pastureYieldFits,
}
export type { ReadyProduction }

import { createProduction } from './production.catalog.ts'
import { migrateProduction } from './production-migration.helper.ts'
import type { ByproductId, FarmProduction, PlayerFarm } from './types.ts'

const REQUIRED_PRODUCTION_FIELDS = [
  'animals',
  'animalSeq',
  'nestLevel',
  'penLevel',
  'fodder',
  'fodderUsed',
  'troughUpdatedAt',
  'poop',
  'poopClearedAt',
  'mosquitoClearedAt',
  'byproducts',
  'machines',
  'pondLevel',
  'pondSlots',
  'orderGenerations',
  'ordersDayKey',
  'ordersCompletedToday',
  'orderRefreshAt',
  'cropBook',
  'animalBook',
  'recipeBook',
] as const satisfies readonly (keyof FarmProduction)[]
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
export { productionFor, wholeQuantity, addStock, byproductCount, setByproduct }
export type { ReadyProduction }

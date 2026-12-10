import { CROP_CATALOG, CROP_IDS } from './crops.catalog.ts'
import { ANIMAL_CATALOG } from './pasture.catalog.ts'
import { FISH_IDS, POND_CATALOG } from './pond.catalog.ts'
import { PRODUCT_IDS, WORKSHOP_RECIPES, ORDER_CONFIG } from './workshop.catalog.ts'
import { hashString, utcDayKey } from './growth.helper.ts'
import { getProgress } from './progression.helper.ts'
import type { PlayerFarm, OrderIngredient } from './types.ts'

const orderPool = (farm: PlayerFarm) => {
  const stock = farm.production
  const pool: { item: OrderIngredient; price: number }[] = []
  for (const id of CROP_IDS)
    if (CROP_CATALOG[id].unlockLevel <= farm.level && CROP_CATALOG[id].source === 'shop')
      pool.push({ item: { kind: 'crop', id, quantity: 1 }, price: CROP_CATALOG[id].sellPrice })
  for (const animal of Object.values(ANIMAL_CATALOG))
    if (animal.level <= getProgress(farm, 'pasture').level)
      pool.push({
        item: { kind: 'byproduct', id: animal.byproductId, quantity: 1 },
        price: animal.byproductPrice,
      })
  for (const id of FISH_IDS)
    if (POND_CATALOG[id].level <= farm.level)
      pool.push({ item: { kind: 'fish', id, quantity: 1 }, price: POND_CATALOG[id].sellPrice })
  for (const id of PRODUCT_IDS)
    if (
      WORKSHOP_RECIPES[id].level <= getProgress(farm, 'workshop').level &&
      WORKSHOP_RECIPES[id].workshop <= (stock?.workshop ?? 0)
    )
      pool.push({ item: { kind: 'product', id, quantity: 1 }, price: WORKSHOP_RECIPES[id].value })
  return pool
}

const orderFor = (farm: PlayerFarm, now: number, slot: number) => {
  if (!Number.isInteger(slot) || slot < 0 || slot >= ORDER_CONFIG.active)
    throw new Error('Choose a valid order slot.')
  const stock = farm.production
  const day = utcDayKey(now)
  const generation = stock?.ordersDayKey === day ? (stock.orderGenerations?.[slot] ?? 0) : 0
  const seed = hashString(farm.uid + ':' + day + ':' + slot + ':' + generation)
  const pool = orderPool(farm)
  const count =
    ORDER_CONFIG.minIngredients +
    (seed % (ORDER_CONFIG.maxIngredients - ORDER_CONFIG.minIngredients + 1))
  const chosen: { item: OrderIngredient; price: number }[] = []
  for (let index = 0; index < count; index++) {
    const picked = pool.splice(hashString(seed + ':' + index) % pool.length, 1)[0]
    const quantity = 1 + (hashString(seed + ':qty:' + index) % 3)
    chosen.push({ item: { ...picked.item, quantity }, price: picked.price })
  }
  const raw = chosen.reduce((sum, entry) => sum + entry.price * entry.item.quantity, 0)
  return {
    slot,
    dayKey: day,
    generation,
    ingredients: chosen.map((entry) => entry.item),
    coins: Math.round(raw * ORDER_CONFIG.coinMultiplier),
    xp: Math.round(
      ORDER_CONFIG.baseXp + getProgress(farm, 'workshop').level * ORDER_CONFIG.xpPerLevel,
    ),
  }
}
const ordersFor = (farm: PlayerFarm, now: number) =>
  Array.from({ length: ORDER_CONFIG.active }, (_, slot) => orderFor(farm, now, slot))
export { orderFor, ordersFor }

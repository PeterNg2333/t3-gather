import { ANIMAL_CATALOG, CAT_SPEC } from './pasture.catalog.ts'
import { DECORATION_CATALOG } from './decorations.catalog.ts'
import { POND_CATALOG } from './pond.catalog.ts'
import { WORKSHOP_RECIPES, WORKSHOP_UPGRADES } from './workshop.catalog.ts'
import type {
  CropId,
  LegacyDecorationId as DecorationId,
  FarmProduction,
  FarmSocial,
  LegacyFishId as FishId,
  PlayerFarm,
  LegacyProductId as ProductId,
} from './types.ts'

const REQUIRED_PRODUCTION_FIELDS = [
  'animals',
  'animalSeq',
  'nestLevel',
  'penLevel',
  'fodder',
  'fodderUsed',
  'fodderScale',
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

const PRODUCTION_LIMITS = {
  stock: 999,
  casts: 1_000_000,
  fishingCooldownMs: 5 * 60_000,
  baitCost: 18,
  milkPrice: ANIMAL_CATALOG.cow.byproductPrice,
  milkCycleMs: ANIMAL_CATALOG.cow.cycleMs,
  feedDurationMs: 60 * 60_000,
  feedCost: 20,
  petCooldownMs: CAT_SPEC.petCooldownMs,
} as const
const ANIMALS = {
  cow: { level: ANIMAL_CATALOG.cow.level, cost: ANIMAL_CATALOG.cow.cost },
  cat: { level: CAT_SPEC.level, cost: CAT_SPEC.cost },
} as const
const WORKSHOPS = WORKSHOP_UPGRADES
interface Recipe {
  id: ProductId
  name: string
  icon: string
  level: number
  workshop: number
  durationMs: number
  milk: number
  crops: Partial<Record<CropId, number>>
  sellPrice: number
}
const RECIPES: Record<ProductId, Recipe> = {
  cream: {
    id: 'cream',
    name: WORKSHOP_RECIPES.cream.name,
    icon: '🥛',
    level: WORKSHOP_RECIPES.cream.level,
    workshop: WORKSHOP_RECIPES.cream.workshop,
    durationMs: WORKSHOP_RECIPES.cream.durationMs,
    milk: 2,
    crops: {},
    sellPrice: WORKSHOP_RECIPES.cream.value,
  },
  jam: {
    id: 'jam',
    name: WORKSHOP_RECIPES.jam.name,
    icon: '🍯',
    level: WORKSHOP_RECIPES.jam.level,
    workshop: WORKSHOP_RECIPES.jam.workshop,
    durationMs: WORKSHOP_RECIPES.jam.durationMs,
    milk: 0,
    crops: { strawberry: 3 },
    sellPrice: WORKSHOP_RECIPES.jam.value,
  },
  bouquet: {
    id: 'bouquet',
    name: WORKSHOP_RECIPES.bouquet.name,
    icon: '💐',
    level: WORKSHOP_RECIPES.bouquet.level,
    workshop: WORKSHOP_RECIPES.bouquet.workshop,
    durationMs: WORKSHOP_RECIPES.bouquet.durationMs,
    milk: 0,
    crops: { rose: 3, lavender: 2 },
    sellPrice: WORKSHOP_RECIPES.bouquet.value,
  },
}
const FISH: Record<FishId, { name: string; icon: string; level: number; price: number }> = {
  carp: {
    name: POND_CATALOG.carp.name,
    icon: '🐟',
    level: POND_CATALOG.carp.level,
    price: POND_CATALOG.carp.sellPrice,
  },
  trout: {
    name: POND_CATALOG.trout.name,
    icon: '🐠',
    level: POND_CATALOG.trout.level,
    price: POND_CATALOG.trout.sellPrice,
  },
  koi: {
    name: POND_CATALOG.koi.name,
    icon: '✨',
    level: POND_CATALOG.koi.level,
    price: POND_CATALOG.koi.sellPrice,
  },
}
const DECORATIONS: Record<
  DecorationId,
  { name: string; icon: string; level: number; cost: number }
> = {
  windmill: { ...DECORATION_CATALOG.windmill, icon: '🌷' },
  gazebo: { ...DECORATION_CATALOG.gazebo, icon: '🏡' },
}
const createProduction = (): FarmProduction => ({
  cow: false,
  cat: false,
  fedUntil: 0,
  milkReadyAt: 0,
  milk: 0,
  catPettedAt: 0,
  workshop: 0,
  job: null,
  products: { cream: 0, jam: 0, bouquet: 0 },
  fish: { carp: 0, trout: 0, koi: 0 },
  fishBook: 0,
  casts: 0,
  nextFishingAt: 0,
  decorations: [],
})
const createSocial = (): FarmSocial => ({ visits: 0, seenVisits: 0, lastSeenAt: 0 })
const productionOf = (farm: PlayerFarm | undefined): FarmProduction => {
  const stock = farm?.production ?? createProduction()
  if (stock.job) return stock
  const machine = stock.machines?.find((entry) => entry.slot === 0)
  if (
    !machine ||
    (machine.recipeId !== 'cream' && machine.recipeId !== 'jam' && machine.recipeId !== 'bouquet')
  )
    return stock
  return { ...stock, job: { recipeId: machine.recipeId, readyAt: machine.readyAt } }
}
const fishForCast = (uid: string, cast: number, level: number): FishId => {
  let hash = 2166136261
  for (const char of `${uid}:${cast}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  const roll = (hash >>> 0) % 100
  if (level >= 5 && roll < 5) return 'koi'
  if (level >= 3 && roll < 30) return 'trout'
  return 'carp'
}
export {
  ANIMALS,
  DECORATIONS,
  FISH,
  PRODUCTION_LIMITS,
  REQUIRED_PRODUCTION_FIELDS,
  RECIPES,
  WORKSHOPS,
  createProduction,
  createSocial,
  fishForCast,
  productionOf,
}

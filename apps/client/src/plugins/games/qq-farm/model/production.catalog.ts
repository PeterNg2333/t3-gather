import { CROP_CATALOG } from './crops.catalog.ts'
import type {
  CropId,
  DecorationId,
  FarmProduction,
  FarmSocial,
  FishId,
  PlayerFarm,
  ProductId,
} from './types.ts'

const PRODUCTION_LIMITS = {
  stock: 999,
  casts: 1_000_000,
  fishingCooldownMs: 5 * 60_000,
  baitCost: 18,
  milkPrice: 30,
  milkCycleMs: 15 * 60_000,
  feedDurationMs: 60 * 60_000,
  feedCost: 20,
  petCooldownMs: 60_000,
} as const
const ANIMALS = { cow: { level: 2, cost: 600 }, cat: { level: 2, cost: 250 } } as const
const WORKSHOPS = [
  { level: 2, cost: 500 },
  { level: 5, cost: 2500 },
] as const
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
    name: 'Fresh cream',
    icon: '🥛',
    level: 2,
    workshop: 1,
    durationMs: 10 * 60_000,
    milk: 2,
    crops: {},
    sellPrice: 120,
  },
  jam: {
    id: 'jam',
    name: 'Strawberry jam',
    icon: '🍯',
    level: 3,
    workshop: 1,
    durationMs: 15 * 60_000,
    milk: 0,
    crops: { strawberry: 3 },
    sellPrice: CROP_CATALOG.strawberry.sellPrice * 6,
  },
  bouquet: {
    id: 'bouquet',
    name: 'Golden bouquet',
    icon: '💐',
    level: 5,
    workshop: 2,
    durationMs: 30 * 60_000,
    milk: 0,
    crops: { rose: 3, lavender: 2 },
    sellPrice: (CROP_CATALOG.rose.sellPrice * 3 + CROP_CATALOG.lavender.sellPrice * 2) * 2,
  },
}
const FISH: Record<FishId, { name: string; icon: string; level: number; price: number }> = {
  carp: { name: 'Pond carp', icon: '🐟', level: 1, price: 12 },
  trout: { name: 'Rainbow trout', icon: '🐠', level: 3, price: 35 },
  koi: { name: 'Golden koi', icon: '✨', level: 5, price: 120 },
}
const DECORATIONS: Record<
  DecorationId,
  { name: string; icon: string; level: number; cost: number }
> = {
  windmill: { name: 'Garden windmill', icon: '🌷', level: 5, cost: 5000 },
  gazebo: { name: 'Golden gazebo', icon: '🏡', level: 8, cost: 15000 },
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
const productionOf = (farm: PlayerFarm | undefined): FarmProduction =>
  farm?.production ?? createProduction()
const fishForCast = (uid: string, cast: number, level: number): FishId => {
  let hash = 2166136261
  for (const char of `${uid}:${cast}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  const roll = (hash >>> 0) % 100
  return level >= 5 && roll < 5 ? 'koi' : level >= 3 && roll < 30 ? 'trout' : 'carp'
}
export {
  ANIMALS,
  DECORATIONS,
  FISH,
  PRODUCTION_LIMITS,
  RECIPES,
  WORKSHOPS,
  createProduction,
  createSocial,
  fishForCast,
  productionOf,
}

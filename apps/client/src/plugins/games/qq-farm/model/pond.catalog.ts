import type { FishId } from './types.ts'
const FISH_IDS = [
  'carp',
  'trout',
  'koi',
  'crab',
  'salmon',
  'arowana',
] as const satisfies readonly FishId[]
interface FishSpec {
  id: FishId
  name: string
  level: number
  fryCost: number
  growMs: number
  harvestQty: number
  sellPrice: number
  harvestXp: number
  assetKey: string
}
const POND_CATALOG: Readonly<Record<FishId, FishSpec>> = {
  carp: {
    id: 'carp',
    name: 'Pond Carp',
    level: 1,
    fryCost: 25,
    growMs: 10 * 60_000,
    harvestQty: 4,
    sellPrice: 15,
    harvestXp: 16,
    assetKey: 'fish-carp',
  },
  trout: {
    id: 'trout',
    name: 'Rainbow Trout',
    level: 4,
    fryCost: 70,
    growMs: 15 * 60_000,
    harvestQty: 4,
    sellPrice: 38,
    harvestXp: 32,
    assetKey: 'fish-trout',
  },
  koi: {
    id: 'koi',
    name: 'Golden Koi',
    level: 8,
    fryCost: 180,
    growMs: 25 * 60_000,
    harvestQty: 4,
    sellPrice: 95,
    harvestXp: 68,
    assetKey: 'fish-koi',
  },
  crab: {
    id: 'crab',
    name: 'Hairy Crab',
    level: 13,
    fryCost: 360,
    growMs: 30 * 60_000,
    harvestQty: 4,
    sellPrice: 185,
    harvestXp: 115,
    assetKey: 'fish-crab',
  },
  salmon: {
    id: 'salmon',
    name: 'Silver Salmon',
    level: 19,
    fryCost: 720,
    growMs: 35 * 60_000,
    harvestQty: 4,
    sellPrice: 360,
    harvestXp: 195,
    assetKey: 'fish-salmon',
  },
  arowana: {
    id: 'arowana',
    name: 'Golden Arowana',
    level: 26,
    fryCost: 1500,
    growMs: 45 * 60_000,
    harvestQty: 4,
    sellPrice: 740,
    harvestXp: 340,
    assetKey: 'fish-arowana',
  },
}
const POND_UPGRADES = [
  { level: 1, cost: 0, slots: 2 },
  { level: 10, cost: 4500, slots: 4 },
  { level: 20, cost: 18000, slots: 6 },
] as const
const POND_LIMITS = { slots: 6, stealQuantity: 1, reserveRatio: 0.5 } as const
export { FISH_IDS, POND_CATALOG, POND_UPGRADES, POND_LIMITS }
export type { FishSpec }

import { XP_EXCHANGE } from './constants.ts'
import type { FishId, PondFishSlot } from './types.ts'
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
const BASE_POND_CATALOG: Readonly<Record<FishId, FishSpec>> = {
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
const POND_BALANCE_V2 = {
  carp: { level: 1, hours: 0.5 },
  trout: { level: 8, hours: 2 },
  koi: { level: 16, hours: 4 },
  crab: { level: 25, hours: 8 },
  salmon: { level: 40, hours: 16 },
  arowana: { level: 55, hours: 24 },
} as const satisfies Readonly<Record<FishId, { level: number; hours: number }>>
const POND_CATALOG = Object.fromEntries(
  FISH_IDS.map((id) => {
    const base = BASE_POND_CATALOG[id]
    const balance = POND_BALANCE_V2[id]
    const gross = 65 * balance.hours ** 0.98 * (1 + balance.level * 0.065) * 2.5
    const sellPrice = Math.ceil(gross / base.harvestQty)
    const totalGross = sellPrice * base.harvestQty
    return [
      id,
      {
        ...base,
        level: balance.level,
        growMs: Math.round(balance.hours * 3_600_000),
        fryCost: Math.floor(totalGross * 0.3),
        sellPrice,
        harvestXp: Math.round(totalGross / (XP_EXCHANGE.coinsPerXp * 2)),
      },
    ]
  }),
) as Readonly<Record<FishId, FishSpec>>
const fishGrowMs = (fish: PondFishSlot): number =>
  fish.timingVersion === 2
    ? POND_BALANCE_V2[fish.fishId].hours * 3_600_000
    : BASE_POND_CATALOG[fish.fishId].growMs
const POND_UPGRADES = [
  { level: 1, cost: 0, slots: 2 },
  { level: 20, cost: 4500, slots: 4 },
  { level: 40, cost: 18000, slots: 6 },
] as const
const POND_LIMITS = { slots: 6, stealQuantity: 1, reserveRatio: 0.5 } as const
export { FISH_IDS, POND_CATALOG, POND_UPGRADES, POND_LIMITS, fishGrowMs }
export type { FishSpec }

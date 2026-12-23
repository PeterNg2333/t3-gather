import { XP_EXCHANGE } from './constants.ts'
import type { FishId, PondFishSlot } from './types.ts'

const FISH_IDS = [
  'carp',
  'trout',
  'koi',
  'crab',
  'salmon',
  'arowana',
  'goldfish',
  'discus',
  'catfish',
  'clownfish',
  'seahorse',
  'manta',
  'king-crab',
  'crystal-jelly',
  'sailfish',
  'whale-shark',
] as const satisfies readonly FishId[]
type FishCategory = 'freshwater' | 'ornamental' | 'coastal'
interface FishSpec {
  id: FishId
  name: string
  category: FishCategory
  level: number
  fryCost: number
  growMs: number
  harvestQty: number
  sellPrice: number
  harvestXp: number
  assetKey: string
}

const fishSpec = (
  id: FishId,
  name: string,
  category: FishCategory,
  level: number,
  hours: number,
  valueTier: number,
): FishSpec => {
  const harvestQty = 4
  const gross = 65 * hours ** 0.98 * (1 + valueTier * 0.065) * 2.5
  const sellPrice = Math.ceil(gross / harvestQty)
  const totalGross = sellPrice * harvestQty
  return {
    id,
    name,
    category,
    level,
    growMs: Math.round(hours * 3_600_000),
    harvestQty,
    sellPrice,
    fryCost: Math.floor(totalGross * 0.3),
    harvestXp: Math.round(totalGross / (XP_EXCHANGE.coinsPerXp * 2)),
    assetKey: 'fish-' + id,
  }
}
const POND_CATALOG: Readonly<Record<FishId, FishSpec>> = {
  carp: fishSpec('carp', 'Pond Carp', 'freshwater', 1, 0.5, 1),
  trout: fishSpec('trout', 'Rainbow Trout', 'freshwater', 4, 2, 8),
  koi: fishSpec('koi', 'Golden Koi', 'ornamental', 7, 4, 16),
  crab: fishSpec('crab', 'Hairy Crab', 'coastal', 13, 8, 25),
  salmon: fishSpec('salmon', 'Silver Salmon', 'coastal', 18, 16, 40),
  arowana: fishSpec('arowana', 'Golden Arowana', 'ornamental', 26, 24, 55),
  goldfish: fishSpec('goldfish', 'Fantail Goldfish', 'ornamental', 2, 1, 4),
  discus: fishSpec('discus', 'Blue Discus', 'ornamental', 9, 5, 19),
  catfish: fishSpec('catfish', 'Spotted Catfish', 'freshwater', 6, 3, 12),
  clownfish: fishSpec('clownfish', 'Clownfish', 'coastal', 11, 6, 22),
  seahorse: fishSpec('seahorse', 'Golden Seahorse', 'ornamental', 36, 16, 68),
  manta: fishSpec('manta', 'Manta Ray', 'coastal', 48, 18, 84),
  'king-crab': fishSpec('king-crab', 'Emperor King Crab', 'coastal', 62, 20, 102),
  'crystal-jelly': fishSpec('crystal-jelly', 'Crystal Jellyfish', 'ornamental', 75, 20, 122),
  sailfish: fishSpec('sailfish', 'Sapphire Sailfish', 'coastal', 88, 22, 144),
  'whale-shark': fishSpec('whale-shark', 'Starry Whale Shark', 'coastal', 100, 24, 170),
}
const legacyMinutes: Partial<Record<FishId, number>> = {
  carp: 10,
  trout: 15,
  koi: 25,
  crab: 30,
  salmon: 35,
  arowana: 45,
}
const fishGrowMs = (fish: PondFishSlot): number => {
  const minutes = legacyMinutes[fish.fishId]
  return fish.timingVersion !== 2 && minutes ? minutes * 60_000 : POND_CATALOG[fish.fishId].growMs
}
const POND_UPGRADES = [
  { level: 1, cost: 0, slots: 2 },
  { level: 5, cost: 4500, slots: 4 },
  { level: 12, cost: 18000, slots: 6 },
  { level: 32, cost: 45000, slots: 8 },
  { level: 58, cost: 110000, slots: 10 },
  { level: 85, cost: 240000, slots: 12 },
] as const
const POND_LIMITS = { slots: 12, stealQuantity: 1, reserveRatio: 0.5 } as const
export { FISH_IDS, POND_CATALOG, POND_UPGRADES, POND_LIMITS, fishGrowMs }
export type { FishSpec, FishCategory }

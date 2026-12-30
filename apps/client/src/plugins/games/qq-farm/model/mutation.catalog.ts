import type { AnimalId, CropMutationId, RatShopOfferId, SoilTier } from './types.ts'

interface CropMutationSpec {
  id: CropMutationId
  icon: string
  bonusCoinRatio: number
  pinecones: number
  weight: number
}

interface RatShopOfferSpec {
  id: RatShopOfferId
  icon: string
  pineconeCost: number
  quantity: number
}

const CROP_MUTATION_IDS = [
  'dewy',
  'giant',
  'golden',
  'rainbow',
] as const satisfies readonly CropMutationId[]

const CROP_MUTATION_CATALOG: Readonly<Record<CropMutationId, CropMutationSpec>> = {
  dewy: { id: 'dewy', icon: '💧', bonusCoinRatio: 0.5, pinecones: 1, weight: 45 },
  giant: { id: 'giant', icon: '🌟', bonusCoinRatio: 1, pinecones: 2, weight: 30 },
  golden: { id: 'golden', icon: '✨', bonusCoinRatio: 1.5, pinecones: 3, weight: 18 },
  rainbow: { id: 'rainbow', icon: '🌈', bonusCoinRatio: 2.5, pinecones: 5, weight: 7 },
}

const SOIL_MUTATION_CHANCE: Readonly<Record<SoilTier, number>> = {
  ordinary: 0.05,
  red: 0.08,
  black: 0.12,
  gold: 0.16,
  amethyst: 0.22,
  sapphire: 0.3,
}

const MUTATION_LIMITS = {
  maxPinecones: 9_999,
  maxCatalysts: 999,
  maxGiantCharms: 999,
  maxRecordedMutations: 1_000_000,
  catalystBonusChance: 0.55,
  maxChance: 0.95,
  favoredWeightBonus: 28,
  catalystRareWeightBonus: 22,
  dailyBlessLimit: 10,
  blessPinecones: 2,
  blessCoins: 10,
  blessXp: 6,
  giantGiftFallbackPinecones: 5,
  giantGiftFallbackCoins: 50,
  giantYieldMultiplier: 1.5,
  giantCollectPinecones: 1,
  giantWholeHarvestMultiplier: 1.5,
  giantWholeHarvestPinecones: 3,
  giantMinScaleTenths: 18,
  giantScaleSpanTenths: 15,
} as const

const GIANT_BLESS_THRESHOLDS = [35, 60, 100] as const

const ANIMAL_BASE_WEIGHT_TENTHS: Readonly<Record<AnimalId, number>> = {
  chicken: 28,
  rabbit: 35,
  duck: 32,
  goose: 65,
  peacock: 55,
  swan: 110,
  cow: 6200,
  sheep: 750,
  pig: 1400,
  goat: 650,
  alpaca: 700,
  deer: 1200,
  penguin: 300,
  turkey: 95,
  squirrel: 12,
  flamingo: 38,
  horse: 5200,
  elephant: 42000,
  fox: 85,
  raccoon: 95,
  crane: 90,
  panda: 1100,
  giraffe: 8500,
  unicorn: 6800,
}

const RAT_SHOP_OFFER_IDS = [
  'catalyst',
  'giant-charm',
  'fast-fert-pack',
  'instant-fert',
  'rare-seed-pouch',
] as const satisfies readonly RatShopOfferId[]

const RAT_SHOP_CATALOG: Readonly<Record<RatShopOfferId, RatShopOfferSpec>> = {
  catalyst: { id: 'catalyst', icon: '🧪', pineconeCost: 4, quantity: 1 },
  'giant-charm': { id: 'giant-charm', icon: '🔮', pineconeCost: 6, quantity: 1 },
  'fast-fert-pack': { id: 'fast-fert-pack', icon: '⚡', pineconeCost: 5, quantity: 3 },
  'instant-fert': { id: 'instant-fert', icon: '🌟', pineconeCost: 8, quantity: 1 },
  'rare-seed-pouch': { id: 'rare-seed-pouch', icon: '🎒', pineconeCost: 10, quantity: 1 },
}

export {
  ANIMAL_BASE_WEIGHT_TENTHS,
  CROP_MUTATION_CATALOG,
  CROP_MUTATION_IDS,
  GIANT_BLESS_THRESHOLDS,
  MUTATION_LIMITS,
  RAT_SHOP_CATALOG,
  RAT_SHOP_OFFER_IDS,
  SOIL_MUTATION_CHANCE,
}
export type { CropMutationSpec, RatShopOfferSpec }

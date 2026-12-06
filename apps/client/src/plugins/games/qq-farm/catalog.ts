import {
  FARM_TUNING,
  FERTILIZER_CONFIG,
  GUARD_DOG_CONFIG,
  scaleCost,
  scaleLevel,
  scaleTime,
} from './constants.ts'
import type {
  CropId,
  CropSpec,
  LandExpansionSpec,
  ShopItemId,
  ShopItemSpec,
  SoilTier,
  SoilTierSpec,
} from './types.ts'

const HOUR = 3600

const SOIL_TIER_ORDER: readonly SoilTier[] = ['ordinary', 'red', 'black', 'gold']

const CLASSIC_SOIL_SPECS: Readonly<Record<SoilTier, SoilTierSpec>> = {
  ordinary: {
    tier: 'ordinary',
    name: 'Ordinary Soil',
    unlockLevel: 1,
    upgradeCost: 0,
    voucherCost: 0,
    yieldMultiplier: 1,
    growthTimeMultiplier: 1,
    xpMultiplier: 1,
    badgeColor: '#9a6b3e',
  },
  red: {
    tier: 'red',
    name: 'Red Soil',
    unlockLevel: 20,
    upgradeCost: 10000,
    voucherCost: 240,
    yieldMultiplier: 1.1,
    growthTimeMultiplier: 0.9,
    xpMultiplier: 1.05,
    badgeColor: '#c94c38',
  },
  black: {
    tier: 'black',
    name: 'Black Soil',
    unlockLevel: 32,
    upgradeCost: 30000,
    voucherCost: 520,
    yieldMultiplier: 2,
    growthTimeMultiplier: 0.8,
    xpMultiplier: 1.1,
    badgeColor: '#374151',
  },
  gold: {
    tier: 'gold',
    name: 'Gold Soil',
    unlockLevel: 44,
    upgradeCost: 70000,
    voucherCost: 960,
    yieldMultiplier: 2.2,
    growthTimeMultiplier: 0.75,
    xpMultiplier: 1.2,
    badgeColor: '#d99b1e',
  },
}

const CROP_IDS: readonly CropId[] = [
  'radish',
  'carrot',
  'corn',
  'strawberry',
  'sunflower',
  'watermelon',
  'pumpkin',
  'rose',
]

const CLASSIC_CROP_SPECS: Readonly<Record<CropId, CropSpec>> = {
  radish: {
    id: 'radish',
    name: 'White Radish',
    unlockLevel: 1,
    minSoil: 'ordinary',
    seasons: 1,
    growthSeconds: 10 * HOUR,
    reMatureSeconds: 0,
    seedCost: 125,
    baseYield: 15,
    sellPrice: 17,
    harvestXp: 15,
    description: 'Classic fast starter crop with dependable coin turnover.',
  },
  carrot: {
    id: 'carrot',
    name: 'Carrot',
    unlockLevel: 1,
    minSoil: 'ordinary',
    seasons: 1,
    growthSeconds: 13 * HOUR,
    reMatureSeconds: 0,
    seedCost: 163,
    baseYield: 18,
    sellPrice: 21,
    harvestXp: 18,
    description: 'Crisp orange roots beloved by every farm neighbor.',
  },
  corn: {
    id: 'corn',
    name: 'Sweet Corn',
    unlockLevel: 3,
    minSoil: 'ordinary',
    seasons: 1,
    growthSeconds: 14 * HOUR,
    reMatureSeconds: 0,
    seedCost: 175,
    baseYield: 19,
    sellPrice: 23,
    harvestXp: 19,
    description: 'Golden stalks delivering steady XP and coin value.',
  },
  strawberry: {
    id: 'strawberry',
    name: 'Strawberry',
    unlockLevel: 10,
    minSoil: 'ordinary',
    seasons: 2,
    growthSeconds: 24 * HOUR,
    reMatureSeconds: 11 * HOUR,
    seedCost: 605,
    baseYield: 12,
    sellPrice: 27,
    harvestXp: 20,
    description: 'Classic 2-season berry bush that regrows automatically after Season 1.',
  },
  sunflower: {
    id: 'sunflower',
    name: 'Sunflower',
    unlockLevel: 12,
    minSoil: 'ordinary',
    seasons: 1,
    growthSeconds: 16 * HOUR,
    reMatureSeconds: 0,
    seedCost: 240,
    baseYield: 20,
    sellPrice: 26,
    harvestXp: 22,
    description: 'Bright sunny blooms with brisk maturity and strong returns.',
  },
  watermelon: {
    id: 'watermelon',
    name: 'Watermelon',
    unlockLevel: 12,
    minSoil: 'red',
    seasons: 2,
    growthSeconds: 28 * HOUR,
    reMatureSeconds: 13 * HOUR,
    seedCost: 708,
    baseYield: 14,
    sellPrice: 29,
    harvestXp: 23,
    description: '2-season striped summer melons thriving in fertile Red Soil.',
  },
  pumpkin: {
    id: 'pumpkin',
    name: 'Golden Pumpkin',
    unlockLevel: 16,
    minSoil: 'red',
    seasons: 1,
    growthSeconds: 22 * HOUR,
    reMatureSeconds: 0,
    seedCost: 325,
    baseYield: 25,
    sellPrice: 30,
    harvestXp: 27,
    description: 'Heavy high-yield harvest grown on upgraded Red Soil.',
  },
  rose: {
    id: 'rose',
    name: 'Golden Rose',
    unlockLevel: 20,
    minSoil: 'black',
    seasons: 1,
    growthSeconds: 27 * HOUR,
    reMatureSeconds: 0,
    seedCost: 480,
    baseYield: 23,
    sellPrice: 36,
    harvestXp: 32,
    description: 'Prestigious high-value blooms cultivated in rich Black Soil.',
  },
}

const CLASSIC_LAND_EXPANSION_SPECS: readonly LandExpansionSpec[] = [
  { plotIndex: 6, unlockLevel: 4, cost: 3000, voucherCost: 120 },
  { plotIndex: 7, unlockLevel: 6, cost: 5000, voucherCost: 180 },
  { plotIndex: 8, unlockLevel: 8, cost: 8000, voucherCost: 240 },
  { plotIndex: 9, unlockLevel: 10, cost: 12000, voucherCost: 300 },
  { plotIndex: 10, unlockLevel: 12, cost: 17000, voucherCost: 380 },
  { plotIndex: 11, unlockLevel: 14, cost: 23000, voucherCost: 460 },
  { plotIndex: 12, unlockLevel: 16, cost: 30000, voucherCost: 560 },
  { plotIndex: 13, unlockLevel: 18, cost: 39000, voucherCost: 660 },
  { plotIndex: 14, unlockLevel: 20, cost: 49000, voucherCost: 780 },
  { plotIndex: 15, unlockLevel: 22, cost: 61000, voucherCost: 900 },
  { plotIndex: 16, unlockLevel: 24, cost: 75000, voucherCost: 1040 },
  { plotIndex: 17, unlockLevel: 26, cost: 90000, voucherCost: 1200 },
]

const buildSoilCatalog = (
  ratio: number = FARM_TUNING.difficultyRatio,
): Readonly<Record<SoilTier, SoilTierSpec>> =>
  Object.fromEntries(
    SOIL_TIER_ORDER.map((tier) => {
      const base = CLASSIC_SOIL_SPECS[tier]
      return [
        tier,
        {
          ...base,
          unlockLevel: scaleLevel(base.unlockLevel, ratio),
          upgradeCost: scaleCost(base.upgradeCost, ratio),
          voucherCost: scaleCost(base.voucherCost, ratio),
        },
      ]
    }),
  ) as Readonly<Record<SoilTier, SoilTierSpec>>

const buildCropCatalog = (
  ratio: number = FARM_TUNING.difficultyRatio,
): Readonly<Record<CropId, CropSpec>> =>
  Object.fromEntries(
    CROP_IDS.map((cropId) => {
      const base = CLASSIC_CROP_SPECS[cropId]
      return [
        cropId,
        {
          ...base,
          unlockLevel: scaleLevel(base.unlockLevel, ratio),
          growthSeconds: scaleTime(base.growthSeconds, ratio),
          reMatureSeconds: scaleTime(base.reMatureSeconds, ratio),
        },
      ]
    }),
  ) as Readonly<Record<CropId, CropSpec>>

const buildLandExpansionTable = (
  ratio: number = FARM_TUNING.difficultyRatio,
): readonly LandExpansionSpec[] =>
  CLASSIC_LAND_EXPANSION_SPECS.map((entry) => ({
    ...entry,
    unlockLevel: scaleLevel(entry.unlockLevel, ratio),
    cost: scaleCost(entry.cost, ratio),
    voucherCost: scaleCost(entry.voucherCost, ratio),
  }))

const SOIL_CATALOG = buildSoilCatalog(FARM_TUNING.difficultyRatio)
const CROP_CATALOG = buildCropCatalog(FARM_TUNING.difficultyRatio)
const LAND_EXPANSION_TABLE = buildLandExpansionTable(FARM_TUNING.difficultyRatio)

const SHOP_ITEM_IDS: readonly ShopItemId[] = [
  'fertilizer-normal',
  'fertilizer-fast',
  'fertilizer-instant',
  'dog-food',
]

const formatTrimLabel = (ms: number): string => {
  const totalMinutes = Math.round(ms / 60_000)
  if (totalMinutes < 60) {
    return `${totalMinutes}m`
  }
  const hours = Math.floor(totalMinutes / 60)
  const mins = totalMinutes % 60
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`
}

const SHOP_ITEM_CATALOG: Readonly<Record<ShopItemId, ShopItemSpec>> = {
  'fertilizer-normal': {
    id: 'fertilizer-normal',
    name: 'Normal Fertilizer',
    coinCost: FERTILIZER_CONFIG.normalCoinCost,
    voucherCost: null,
    description: `Trims ${formatTrimLabel(FERTILIZER_CONFIG.normalReductionMs)} off growth time (1 use per crop season).`,
  },
  'fertilizer-fast': {
    id: 'fertilizer-fast',
    name: 'Fast Fertilizer',
    coinCost: null,
    voucherCost: FERTILIZER_CONFIG.fastVoucherCost,
    description: `Trims ${formatTrimLabel(FERTILIZER_CONFIG.fastReductionMs)} off growth time with unlimited uses per season.`,
  },
  'fertilizer-instant': {
    id: 'fertilizer-instant',
    name: 'Instant Fertilizer',
    coinCost: null,
    voucherCost: FERTILIZER_CONFIG.instantVoucherCost,
    description: 'Instantly matures the current crop season on any growing plot.',
  },
  'dog-food': {
    id: 'dog-food',
    name: 'Guard Dog Food',
    coinCost: GUARD_DOG_CONFIG.foodCoinCost,
    voucherCost: GUARD_DOG_CONFIG.foodVoucherCost,
    description: 'Keeps your Guard Dog awake and alert for 12 hours.',
  },
}

const soilTierRank = (tier: SoilTier): number => SOIL_TIER_ORDER.indexOf(tier)

const nextSoilTier = (tier: SoilTier): SoilTier | null => {
  const index = soilTierRank(tier)
  return index >= 0 && index + 1 < SOIL_TIER_ORDER.length ? SOIL_TIER_ORDER[index + 1] : null
}

const getExpansionSpec = (plotIndex: number): LandExpansionSpec | null =>
  LAND_EXPANSION_TABLE.find((entry) => entry.plotIndex === plotIndex) ?? null

export {
  CLASSIC_CROP_SPECS,
  CLASSIC_LAND_EXPANSION_SPECS,
  CLASSIC_SOIL_SPECS,
  CROP_CATALOG,
  CROP_IDS,
  LAND_EXPANSION_TABLE,
  SHOP_ITEM_CATALOG,
  SHOP_ITEM_IDS,
  SOIL_CATALOG,
  SOIL_TIER_ORDER,
  buildCropCatalog,
  buildLandExpansionTable,
  buildSoilCatalog,
  getExpansionSpec,
  nextSoilTier,
  soilTierRank,
}

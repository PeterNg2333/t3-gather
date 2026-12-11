import { FARM_TUNING, scaleCost, scaleLevel } from './constants.ts'
import type { LandExpansionSpec, SoilTier, SoilTierSpec } from './types.ts'

const SOIL_TIER_ORDER: readonly SoilTier[] = ['ordinary', 'red', 'black', 'gold']

const BASE_SOIL_SPECS: Readonly<Record<SoilTier, SoilTierSpec>> = {
  ordinary: {
    tier: 'ordinary',
    requiredUnlockedPlots: 0,
    requiredBlackPlots: 0,
    name: 'Ordinary Soil',
    unlockLevel: 2,
    upgradeCost: 0,
    voucherCost: 0,
    yieldMultiplier: 1,
    growthTimeMultiplier: 1,
    xpMultiplier: 1,
    badgeColor: '#9a6b3e',
  },
  red: {
    tier: 'red',
    requiredUnlockedPlots: 12,
    requiredBlackPlots: 0,
    name: 'Red Soil',
    unlockLevel: 20,
    upgradeCost: 12000,
    voucherCost: 480,
    yieldMultiplier: 2,
    growthTimeMultiplier: 0.95,
    xpMultiplier: 1.05,
    badgeColor: '#c94c38',
  },
  black: {
    tier: 'black',
    requiredUnlockedPlots: 18,
    requiredBlackPlots: 0,
    name: 'Black Soil',
    unlockLevel: 36,
    upgradeCost: 44000,
    voucherCost: 1040,
    yieldMultiplier: 3,
    growthTimeMultiplier: 0.9,
    xpMultiplier: 1.15,
    badgeColor: '#374151',
  },
  gold: {
    tier: 'gold',
    requiredUnlockedPlots: 0,
    requiredBlackPlots: 12,
    name: 'Gold Soil',
    unlockLevel: 50,
    upgradeCost: 130000,
    voucherCost: 1920,
    yieldMultiplier: 4,
    growthTimeMultiplier: 0.8,
    xpMultiplier: 1.25,
    badgeColor: '#d99b1e',
  },
}

const BASE_LAND_EXPANSION_SPECS: readonly LandExpansionSpec[] = [
  { plotIndex: 6, unlockLevel: 4, cost: 2000, voucherCost: 160 },
  { plotIndex: 7, unlockLevel: 8, cost: 4000, voucherCost: 240 },
  { plotIndex: 8, unlockLevel: 12, cost: 7000, voucherCost: 320 },
  { plotIndex: 9, unlockLevel: 14, cost: 11000, voucherCost: 400 },
  { plotIndex: 10, unlockLevel: 16, cost: 16000, voucherCost: 500 },
  { plotIndex: 11, unlockLevel: 18, cost: 22000, voucherCost: 600 },
  { plotIndex: 12, unlockLevel: 22, cost: 29000, voucherCost: 720 },
  { plotIndex: 13, unlockLevel: 24, cost: 37000, voucherCost: 840 },
  { plotIndex: 14, unlockLevel: 26, cost: 46000, voucherCost: 980 },
  { plotIndex: 15, unlockLevel: 30, cost: 56000, voucherCost: 1120 },
  { plotIndex: 16, unlockLevel: 32, cost: 68000, voucherCost: 1280 },
  { plotIndex: 17, unlockLevel: 34, cost: 84000, voucherCost: 1440 },
]

const buildSoilCatalog = (
  ratio: number = FARM_TUNING.difficultyRatio,
): Readonly<Record<SoilTier, SoilTierSpec>> =>
  Object.fromEntries(
    SOIL_TIER_ORDER.map((tier) => {
      const base = BASE_SOIL_SPECS[tier]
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

const buildLandExpansionTable = (
  ratio: number = FARM_TUNING.difficultyRatio,
): readonly LandExpansionSpec[] =>
  BASE_LAND_EXPANSION_SPECS.map((entry) => ({
    ...entry,
    unlockLevel: scaleLevel(entry.unlockLevel, ratio),
    cost: scaleCost(entry.cost, ratio),
    voucherCost: scaleCost(entry.voucherCost, ratio),
  }))

const SOIL_CATALOG = buildSoilCatalog(FARM_TUNING.difficultyRatio)
const LAND_EXPANSION_TABLE = buildLandExpansionTable(FARM_TUNING.difficultyRatio)

const soilTierRank = (tier: SoilTier): number => SOIL_TIER_ORDER.indexOf(tier)

const nextSoilTier = (tier: SoilTier): SoilTier | null => {
  const index = soilTierRank(tier)
  return index >= 0 && index + 1 < SOIL_TIER_ORDER.length ? SOIL_TIER_ORDER[index + 1] : null
}

const getExpansionSpec = (plotIndex: number): LandExpansionSpec | null =>
  LAND_EXPANSION_TABLE.find((entry) => entry.plotIndex === plotIndex) ?? null

export {
  BASE_LAND_EXPANSION_SPECS,
  BASE_SOIL_SPECS,
  LAND_EXPANSION_TABLE,
  SOIL_CATALOG,
  SOIL_TIER_ORDER,
  buildLandExpansionTable,
  buildSoilCatalog,
  getExpansionSpec,
  nextSoilTier,
  soilTierRank,
}

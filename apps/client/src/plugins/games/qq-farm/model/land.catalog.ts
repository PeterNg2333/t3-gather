import { FARM_TUNING, scaleCost, scaleLevel } from './constants.ts'
import type { LandExpansionSpec, SoilTier, SoilTierSpec } from './types.ts'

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
const LAND_EXPANSION_TABLE = buildLandExpansionTable(FARM_TUNING.difficultyRatio)

const soilTierRank = (tier: SoilTier): number => SOIL_TIER_ORDER.indexOf(tier)

const nextSoilTier = (tier: SoilTier): SoilTier | null => {
  const index = soilTierRank(tier)
  return index >= 0 && index + 1 < SOIL_TIER_ORDER.length ? SOIL_TIER_ORDER[index + 1] : null
}

const getExpansionSpec = (plotIndex: number): LandExpansionSpec | null =>
  LAND_EXPANSION_TABLE.find((entry) => entry.plotIndex === plotIndex) ?? null

export {
  CLASSIC_LAND_EXPANSION_SPECS,
  CLASSIC_SOIL_SPECS,
  LAND_EXPANSION_TABLE,
  SOIL_CATALOG,
  SOIL_TIER_ORDER,
  buildLandExpansionTable,
  buildSoilCatalog,
  getExpansionSpec,
  nextSoilTier,
  soilTierRank,
}

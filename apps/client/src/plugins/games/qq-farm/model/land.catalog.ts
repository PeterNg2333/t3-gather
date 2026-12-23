import { FARM_TUNING, scaleCost, scaleLevel } from './constants.ts'
import type { LandExpansionSpec, SoilTier, SoilTierSpec } from './types.ts'

const SOIL_TIER_ORDER: readonly SoilTier[] = [
  'ordinary',
  'red',
  'black',
  'gold',
  'amethyst',
  'sapphire',
]

const BASE_SOIL_SPECS: Readonly<Record<SoilTier, SoilTierSpec>> = {
  ordinary: {
    tier: 'ordinary',
    requiredUnlockedPlots: 0,
    requiredMinSoil: null,
    requiredMinSoilPlots: 0,
    name: 'Ordinary Soil',
    unlockLevel: 2,
    upgradeCost: 0,
    yieldMultiplier: 1,
    growthTimeMultiplier: 1,
    xpMultiplier: 1,
    badgeColor: '#9a6b3e',
  },
  red: {
    tier: 'red',
    requiredUnlockedPlots: 12,
    requiredMinSoil: null,
    requiredMinSoilPlots: 0,
    name: 'Red Soil',
    unlockLevel: 20,
    upgradeCost: 4000,
    yieldMultiplier: 2,
    growthTimeMultiplier: 0.95,
    xpMultiplier: 1.05,
    badgeColor: '#c94c38',
  },
  black: {
    tier: 'black',
    requiredUnlockedPlots: 18,
    requiredMinSoil: null,
    requiredMinSoilPlots: 0,
    name: 'Black Soil',
    unlockLevel: 36,
    upgradeCost: 15000,
    yieldMultiplier: 3,
    growthTimeMultiplier: 0.9,
    xpMultiplier: 1.15,
    badgeColor: '#374151',
  },
  gold: {
    tier: 'gold',
    requiredUnlockedPlots: 0,
    requiredMinSoil: 'black',
    requiredMinSoilPlots: 12,
    name: 'Gold Soil',
    unlockLevel: 50,
    upgradeCost: 40000,
    yieldMultiplier: 4,
    growthTimeMultiplier: 0.8,
    xpMultiplier: 1.25,
    badgeColor: '#d99b1e',
  },
  amethyst: {
    tier: 'amethyst',
    requiredUnlockedPlots: 24,
    requiredMinSoil: 'gold',
    requiredMinSoilPlots: 12,
    name: 'Amethyst Soil',
    unlockLevel: 70,
    upgradeCost: 120000,
    yieldMultiplier: 5,
    growthTimeMultiplier: 0.75,
    xpMultiplier: 1.4,
    badgeColor: '#8b5cf6',
  },
  sapphire: {
    tier: 'sapphire',
    requiredUnlockedPlots: 24,
    requiredMinSoil: 'amethyst',
    requiredMinSoilPlots: 12,
    name: 'Sapphire Soil',
    unlockLevel: 92,
    upgradeCost: 300000,
    yieldMultiplier: 6,
    growthTimeMultiplier: 0.7,
    xpMultiplier: 1.6,
    badgeColor: '#2563eb',
  },
}

const BASE_LAND_EXPANSION_SPECS: readonly LandExpansionSpec[] = [
  { plotIndex: 6, unlockLevel: 4, cost: 1000 },
  { plotIndex: 7, unlockLevel: 8, cost: 2000 },
  { plotIndex: 8, unlockLevel: 12, cost: 3500 },
  { plotIndex: 9, unlockLevel: 14, cost: 5500 },
  { plotIndex: 10, unlockLevel: 16, cost: 8000 },
  { plotIndex: 11, unlockLevel: 18, cost: 11000 },
  { plotIndex: 12, unlockLevel: 22, cost: 14500 },
  { plotIndex: 13, unlockLevel: 24, cost: 18500 },
  { plotIndex: 14, unlockLevel: 26, cost: 23000 },
  { plotIndex: 15, unlockLevel: 30, cost: 28000 },
  { plotIndex: 16, unlockLevel: 32, cost: 34000 },
  { plotIndex: 17, unlockLevel: 34, cost: 42000 },
  { plotIndex: 18, unlockLevel: 38, cost: 52000 },
  { plotIndex: 19, unlockLevel: 44, cost: 65000 },
  { plotIndex: 20, unlockLevel: 52, cost: 82000 },
  { plotIndex: 21, unlockLevel: 60, cost: 105000 },
  { plotIndex: 22, unlockLevel: 72, cost: 135000 },
  { plotIndex: 23, unlockLevel: 84, cost: 175000 },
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
